//! The stdio bridge. Agents such as Claude Desktop start the app as a command.
//! The bridge reads JSON-RPC lines on stdin, posts them to the running server and writes the answers to stdout.
//! It writes nothing else to stdout. Logs would break the protocol.

use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncBufRead, AsyncBufReadExt, AsyncWrite, AsyncWriteExt};
use tokio::task::JoinSet;

const VERSION_KEY: &str = "io.modelcontextprotocol/protocolVersion";
/// From this version on a request carries the headers Mcp-Method and Mcp-Name.
const HEADERS_FROM: &str = "2026-07-28";
/// The user has two minutes to approve a call. The bridge waits a little longer.
const REQUEST_TIMEOUT_SECS: u64 = 330;

pub struct BridgeConfig {
    /// The full URL of the endpoint, for example http://127.0.0.1:47830/mcp.
    pub url: String,
    pub token: String,
}

impl BridgeConfig {
    pub fn local(port: u16, token: impl Into<String>) -> Self {
        Self {
            url: format!("http://127.0.0.1:{port}{}", crate::ENDPOINT_PATH),
            token: token.into(),
        }
    }
}

fn error_line(id: &Value, code: i64, message: &str) -> String {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }).to_string()
}

/// The protocol version of a message. A message of a stateless version names it in its _meta.
fn version_of(msg: &Value, negotiated: &Option<String>) -> Option<String> {
    msg.pointer("/params/_meta")
        .and_then(|m| m.get(VERSION_KEY))
        .and_then(Value::as_str)
        .map(str::to_string)
        .or_else(|| negotiated.clone())
}

/// The headers that go with a message.
pub fn request_headers(msg: &Value, negotiated: &Option<String>) -> Vec<(&'static str, String)> {
    let mut out = Vec::new();
    let Some(version) = version_of(msg, negotiated) else {
        return out;
    };
    out.push(("MCP-Protocol-Version", version.clone()));
    let Some(method) = msg.get("method").and_then(Value::as_str) else {
        return out;
    };
    if version.as_str() >= HEADERS_FROM {
        out.push(("Mcp-Method", method.to_string()));
        let name = match method {
            "tools/call" | "prompts/get" => msg.pointer("/params/name"),
            "resources/read" | "resources/subscribe" | "resources/unsubscribe" => msg.pointer("/params/uri"),
            _ => None,
        };
        if let Some(name) = name.and_then(Value::as_str)
            && name.bytes().all(|b| (0x20..0x7f).contains(&b))
        {
            out.push(("Mcp-Name", name.to_string()));
        }
    }
    out
}

struct Shared<W> {
    out: tokio::sync::Mutex<W>,
    negotiated: Mutex<Option<String>>,
    http: reqwest::Client,
    cfg: BridgeConfig,
}

impl<W: AsyncWrite + Unpin> Shared<W> {
    async fn write(&self, line: &str) {
        let mut out = self.out.lock().await;
        let _ = out.write_all(line.as_bytes()).await;
        let _ = out.write_all(b"\n").await;
        let _ = out.flush().await;
    }

    /// Writes one message from the server. Remembers the version that initialize negotiated.
    async fn forward(&self, text: &str, is_initialize: bool) {
        let Ok(value) = serde_json::from_str::<Value>(text) else {
            return;
        };
        if is_initialize
            && let Some(v) = value.pointer("/result/protocolVersion").and_then(Value::as_str)
        {
            *self.negotiated.lock().unwrap() = Some(v.to_string());
        }
        self.write(&value.to_string()).await;
    }

    async fn handle(&self, line: String) {
        let msg: Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => {
                self.write(&error_line(&Value::Null, -32700, "Parse error")).await;
                return;
            }
        };
        let id = msg.get("id").cloned();
        let is_request = id.is_some() && msg.get("method").is_some();
        let is_initialize = msg.get("method").and_then(Value::as_str) == Some("initialize");
        let negotiated = self.negotiated.lock().unwrap().clone();
        let mut req = self
            .http
            .post(&self.cfg.url)
            .bearer_auth(&self.cfg.token)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json, text/event-stream")
            .body(line);
        for (k, v) in request_headers(&msg, &negotiated) {
            req = req.header(k, v);
        }
        let fail = |message: String| async move {
            if is_request {
                self.write(&error_line(id.as_ref().unwrap_or(&Value::Null), -32000, &message)).await;
            }
        };
        let res = match req.send().await {
            Ok(r) => r,
            Err(e) if e.is_connect() => {
                fail("rustyex is not running or its MCP server is off. Start rustyex and turn the MCP server on in Settings, Integrations.".into()).await;
                return;
            }
            Err(e) => {
                fail(format!("The request to rustyex failed. {e}")).await;
                return;
            }
        };
        let status = res.status();
        if status == reqwest::StatusCode::UNAUTHORIZED {
            fail("rustyex refused the token. Copy the current token from Settings, Integrations.".into()).await;
            return;
        }
        let is_stream = res
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("text/event-stream"));
        if is_stream {
            self.read_stream(res, is_initialize).await;
            return;
        }
        let body = res.text().await.unwrap_or_default();
        if body.trim().is_empty() {
            if !status.is_success() {
                fail(format!("rustyex answered HTTP {status}.")).await;
            }
            return;
        }
        if serde_json::from_str::<Value>(&body).is_ok() {
            self.forward(&body, is_initialize).await;
        } else if !status.is_success() {
            fail(format!("rustyex answered HTTP {status}. {}", body.trim())).await;
        }
    }

    /// Reads server sent events. The data of each event is one JSON-RPC message.
    async fn read_stream(&self, res: reqwest::Response, is_initialize: bool) {
        use futures_util::StreamExt;
        let mut stream = res.bytes_stream();
        let mut buf = String::new();
        let mut data = String::new();
        while let Some(chunk) = stream.next().await {
            let Ok(chunk) = chunk else { break };
            buf.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(pos) = buf.find('\n') {
                let line: String = buf.drain(..=pos).collect();
                let line = line.trim_end_matches(['\r', '\n']);
                if line.is_empty() {
                    if !data.is_empty() {
                        self.forward(&data, is_initialize).await;
                        data.clear();
                    }
                } else if let Some(rest) = line.strip_prefix("data:") {
                    if !data.is_empty() {
                        data.push('\n');
                    }
                    data.push_str(rest.strip_prefix(' ').unwrap_or(rest));
                }
            }
        }
        if !data.is_empty() {
            self.forward(&data, is_initialize).await;
        }
    }
}

/// Runs until the input ends. Each line is handled at once, so a slow call blocks no other call.
pub async fn run<R, W>(cfg: BridgeConfig, input: R, output: W) -> std::io::Result<()>
where
    R: AsyncBufRead + Unpin,
    W: AsyncWrite + Unpin + Send + 'static,
{
    let http = reqwest::Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(std::io::Error::other)?;
    let shared = Arc::new(Shared {
        out: tokio::sync::Mutex::new(output),
        negotiated: Mutex::new(None),
        http,
        cfg,
    });
    let mut lines = input.lines();
    let mut tasks = JoinSet::new();
    while let Some(line) = lines.next_line().await? {
        if line.trim().is_empty() {
            continue;
        }
        let shared = shared.clone();
        tasks.spawn(async move { shared.handle(line).await });
    }
    while tasks.join_next().await.is_some() {}
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stateless_request_gets_the_standard_headers() {
        let msg = json!({"jsonrpc":"2.0","id":1,"method":"tools/call",
            "params":{"name":"list_spaces","_meta":{VERSION_KEY:"2026-07-28"}}});
        let h = request_headers(&msg, &None);
        assert!(h.contains(&("MCP-Protocol-Version", "2026-07-28".to_string())));
        assert!(h.contains(&("Mcp-Method", "tools/call".to_string())));
        assert!(h.contains(&("Mcp-Name", "list_spaces".to_string())));
    }

    #[test]
    fn an_old_version_gets_only_the_version_header() {
        let msg = json!({"jsonrpc":"2.0","id":2,"method":"tools/list"});
        let h = request_headers(&msg, &Some("2025-11-25".into()));
        assert_eq!(h, vec![("MCP-Protocol-Version", "2025-11-25".to_string())]);
    }

    #[test]
    fn a_message_without_a_known_version_gets_no_headers() {
        let msg = json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}});
        assert!(request_headers(&msg, &None).is_empty());
    }
}
