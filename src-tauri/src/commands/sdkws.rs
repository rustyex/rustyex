//! A websocket for the Webex JS SDK. The webview sends the Origin of the app on the handshake,
//! and Webex may refuse it as it refuses HTTPS requests with that Origin. The UI opens the Mercury
//! socket of the SDK here when the webview socket fails. This side sends no Origin header and relays
//! frames to the window through the Tauri event "sdk-ws".
//! Only wss urls on the hosts of sdkhttp.rs are allowed. Nothing here logs the url, frames or the
//! close reason, because the url query and the frames can hold the access token.

use super::CmdResult;
use super::sdkhttp::HOST_SUFFIXES;
use base64::{Engine as _, engine::general_purpose::STANDARD};
use futures_util::{SinkExt, StreamExt};
use reqwest::Url;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;
use tokio::time::Instant;
use tokio_tungstenite::tungstenite::{
    self, Message,
    client::IntoClientRequest,
    http::HeaderValue,
    protocol::{CloseFrame, frame::coding::CloseCode},
};

/// The Tauri event that carries socket events to the window.
pub const EVENT: &str = "sdk-ws";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// After a local close the server has this long to answer with its close frame.
const CLOSE_WAIT: Duration = Duration::from_secs(5);
/// A write that takes longer counts as failed. A dead network must not block the relay.
const SEND_TIMEOUT: Duration = Duration::from_secs(10);
/// A socket without a command from the UI for this long closes. The SDK pings every 15 s.
const IDLE_LIMIT: Duration = Duration::from_secs(120);
/// The close code for a socket that ended without a close frame.
const ABNORMAL: u16 = 1006;
const MAX_ID: usize = 64;

/// One event for the UI. The kind is open, text, binary, error or close.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WsEvent {
    pub id: String,
    pub kind: &'static str,
    /// Text of a text frame, base64 of a binary frame, the error text, or the chosen subprotocol on open.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl WsEvent {
    fn new(id: &str, kind: &'static str) -> Self {
        Self { id: id.to_string(), kind, data: None, code: None, reason: None }
    }
    fn with_data(mut self, d: String) -> Self {
        self.data = Some(d);
        self
    }
    fn closed(id: &str, code: u16, reason: String) -> Self {
        let mut e = Self::new(id, "close");
        e.code = Some(code);
        e.reason = Some(reason);
        e
    }
}

/// A command from the UI to one socket.
#[derive(Debug)]
pub enum Cmd {
    Text(String),
    Binary(Vec<u8>),
    Close(u16, String),
}

/// True for a wss url on a Webex host without user info.
pub fn ws_host_allowed(url: &Url) -> bool {
    if url.scheme() != "wss" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match url.host_str() {
        Some(h) => {
            let h = h.to_ascii_lowercase();
            HOST_SUFFIXES.iter().any(|s| h.ends_with(s) && h.len() > s.len())
        }
        None => false,
    }
}

/// A valid close code to send. The SDK uses 1000 and 3000 to 4999. Others become 1000.
pub fn close_code(code: Option<u16>) -> u16 {
    match code {
        Some(c) if c == 1000 || (3000..=4999).contains(&c) => c,
        _ => 1000,
    }
}

/// Cuts a close reason to the 123 bytes that a close frame holds.
fn short_reason(r: &str) -> String {
    let mut end = r.len().min(123);
    while !r.is_char_boundary(end) {
        end -= 1;
    }
    r[..end].to_string()
}

/// A short error text without the url.
fn describe(e: &tungstenite::Error) -> String {
    match e {
        tungstenite::Error::Http(res) => format!("http {}", res.status().as_u16()),
        tungstenite::Error::Io(_) => "network error".into(),
        tungstenite::Error::Tls(_) => "tls error".into(),
        tungstenite::Error::Url(_) => "bad url".into(),
        tungstenite::Error::Protocol(_) | tungstenite::Error::HttpFormat(_) => "protocol error".into(),
        _ => "connect failed".into(),
    }
}

#[allow(deprecated)] // The ring provider is deprecated for missing post-quantum support. We want ring only.
fn tls_config() -> std::sync::Arc<rustls::ClientConfig> {
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = std::sync::Arc::new(rustls::crypto::ring::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .expect("ring supports the default protocol versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
    std::sync::Arc::new(config)
}

/// Opens one socket and relays it until it closes. The last event is always a close event.
/// The allow check runs again here, so a test can pass a check that takes ws urls.
pub async fn run_socket(
    id: String,
    url: String,
    protocols: Vec<String>,
    allow: fn(&Url) -> bool,
    mut rx: mpsc::UnboundedReceiver<Cmd>,
    emit: impl Fn(WsEvent),
) {
    let fail = |msg: &str| {
        emit(WsEvent::new(&id, "error").with_data(msg.to_string()));
        emit(WsEvent::closed(&id, ABNORMAL, String::new()));
    };
    let parsed = match Url::parse(&url) {
        Ok(u) if allow(&u) => u,
        _ => return fail("host not allowed"),
    };
    let mut req = match parsed.as_str().into_client_request() {
        Ok(r) => r,
        Err(e) => return fail(&describe(&e)),
    };
    let protocols: Vec<String> = protocols.into_iter().filter(|p| !p.is_empty()).collect();
    if !protocols.is_empty() {
        match HeaderValue::from_str(&protocols.join(", ")) {
            Ok(v) => {
                req.headers_mut().insert("Sec-WebSocket-Protocol", v);
            }
            Err(_) => return fail("bad protocol"),
        }
    }
    let connector = tokio_tungstenite::Connector::Rustls(tls_config());
    let connect = tokio::time::timeout(
        CONNECT_TIMEOUT,
        tokio_tungstenite::connect_async_tls_with_config(req, None, false, Some(connector)),
    );
    tokio::pin!(connect);
    // A close from the UI while the handshake runs ends the attempt.
    let (mut ws, res) = loop {
        tokio::select! {
            r = &mut connect => match r {
                Ok(Ok(pair)) => break pair,
                Ok(Err(e)) => return fail(&describe(&e)),
                Err(_) => return fail("timeout"),
            },
            cmd = rx.recv() => match cmd {
                Some(Cmd::Close(..)) | None => {
                    emit(WsEvent::closed(&id, ABNORMAL, String::new()));
                    return;
                }
                Some(_) => {} // The UI does not send before open.
            },
        }
    };
    let chosen = res
        .headers()
        .get("sec-websocket-protocol")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    emit(WsEvent::new(&id, "open").with_data(chosen));

    let mut got: Option<(u16, String)> = None;
    let mut closing_since: Option<Instant> = None;
    let mut last_cmd = Instant::now();
    loop {
        // While closing, wait CLOSE_WAIT for the server. Before that, close a socket that the UI
        // stopped using. A reloaded window leaves its sockets behind, and the SDK pings every 15 s.
        let deadline = closing_since.map(|t| t + CLOSE_WAIT).unwrap_or(last_cmd + IDLE_LIMIT);
        tokio::select! {
            // Frames from the server come first, so a close code is not lost to a failed send.
            biased;
            frame = ws.next() => match frame {
                Some(Ok(Message::Text(t))) => emit(WsEvent::new(&id, "text").with_data(t.as_str().to_string())),
                Some(Ok(Message::Binary(b))) => emit(WsEvent::new(&id, "binary").with_data(STANDARD.encode(&b))),
                Some(Ok(Message::Close(f))) => {
                    got = Some(f.map(|f| (u16::from(f.code), f.reason.as_str().to_string())).unwrap_or((1005, String::new())));
                    closing_since.get_or_insert_with(Instant::now);
                }
                Some(Ok(_)) => {} // Ping and pong. Tungstenite answers pings itself.
                Some(Err(e)) => {
                    if got.is_none() && closing_since.is_none() {
                        emit(WsEvent::new(&id, "error").with_data(describe(&e)));
                    }
                    break;
                }
                None => break,
            },
            cmd = rx.recv(), if closing_since.is_none() => {
                last_cmd = Instant::now();
                let msg = match cmd {
                    Some(Cmd::Text(t)) => Message::Text(t.into()),
                    Some(Cmd::Binary(b)) => Message::Binary(b.into()),
                    Some(Cmd::Close(code, reason)) => {
                        let frame = CloseFrame { code: CloseCode::from(close_code(Some(code))), reason: short_reason(&reason).into() };
                        closing_since = Some(Instant::now());
                        let _ = tokio::time::timeout(SEND_TIMEOUT, ws.close(Some(frame))).await;
                        continue;
                    }
                    None => {
                        closing_since = Some(Instant::now());
                        let _ = tokio::time::timeout(SEND_TIMEOUT, ws.close(None)).await;
                        continue;
                    }
                };
                if !matches!(tokio::time::timeout(SEND_TIMEOUT, ws.send(msg)).await, Ok(Ok(()))) {
                    // Keep reading for a while. The server may still send its close frame.
                    emit(WsEvent::new(&id, "error").with_data("send failed".into()));
                    closing_since = Some(Instant::now());
                }
            },
            _ = tokio::time::sleep_until(deadline) => {
                if closing_since.is_some() {
                    break;
                }
                closing_since = Some(Instant::now());
                let frame = CloseFrame { code: CloseCode::Away, reason: "idle".into() };
                let _ = tokio::time::timeout(SEND_TIMEOUT, ws.close(Some(frame))).await;
            },
        }
    }
    let (code, reason) = got.unwrap_or((ABNORMAL, String::new()));
    emit(WsEvent::closed(&id, code, reason));
}

/// The open sockets by id. Each entry sends commands to the task of one socket.
fn sockets() -> &'static Mutex<HashMap<String, mpsc::UnboundedSender<Cmd>>> {
    static MAP: OnceLock<Mutex<HashMap<String, mpsc::UnboundedSender<Cmd>>>> = OnceLock::new();
    MAP.get_or_init(Default::default)
}

fn sender(id: &str) -> CmdResult<mpsc::UnboundedSender<Cmd>> {
    sockets()
        .lock()
        .map_err(|_| "socket table poisoned".to_string())?
        .get(id)
        .cloned()
        .ok_or_else(|| "no such socket".to_string())
}

/// Opens a websocket for the SDK. Events go to the calling window only. The UI makes the id
/// and listens before it calls this, so no event gets lost.
#[tauri::command]
pub async fn sdk_ws_open(
    app: AppHandle,
    webview: tauri::Webview,
    id: String,
    url: String,
    protocols: Option<Vec<String>>,
) -> CmdResult<()> {
    if id.is_empty() || id.len() > MAX_ID {
        return Err("bad id".into());
    }
    let parsed = Url::parse(&url).map_err(|_| "bad url".to_string())?;
    if !ws_host_allowed(&parsed) {
        return Err("host not allowed".into());
    }
    let (tx, rx) = mpsc::unbounded_channel();
    {
        let mut map = sockets().lock().map_err(|_| "socket table poisoned".to_string())?;
        if map.contains_key(&id) {
            return Err("socket id in use".into());
        }
        map.insert(id.clone(), tx);
    }
    let label = webview.label().to_string();
    tauri::async_runtime::spawn(async move {
        let emit_app = app.clone();
        let emit_label = label.clone();
        let emit = move |e: WsEvent| {
            let _ = emit_app.emit_to(emit_label.as_str(), EVENT, e);
        };
        run_socket(id.clone(), url, protocols.unwrap_or_default(), ws_host_allowed, rx, emit).await;
        if let Ok(mut map) = sockets().lock() {
            map.remove(&id);
        }
    });
    Ok(())
}

/// Sends one frame. Text goes as a text frame. Binary is base64 and goes as a binary frame.
#[tauri::command]
pub fn sdk_ws_send(id: String, text: Option<String>, binary: Option<String>) -> CmdResult<()> {
    let cmd = match (text, binary) {
        (Some(t), None) => Cmd::Text(t),
        (None, Some(b)) => Cmd::Binary(STANDARD.decode(b).map_err(|_| "bad body".to_string())?),
        _ => return Err("send text or binary".into()),
    };
    sender(&id)?.send(cmd).map_err(|_| "socket closed".to_string())
}

/// Closes a socket. A socket that is still connecting stops and reports code 1006.
#[tauri::command]
pub fn sdk_ws_close(id: String, code: Option<u16>, reason: Option<String>) -> CmdResult<()> {
    match sender(&id) {
        Ok(tx) => {
            let _ = tx.send(Cmd::Close(close_code(code), reason.unwrap_or_default()));
            Ok(())
        }
        // The socket ended already. Closing it again is fine.
        Err(_) => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::io::AsyncWriteExt;
    use tokio::net::TcpListener;
    use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};

    fn u(s: &str) -> Url { Url::parse(s).unwrap() }
    fn any_host(_: &Url) -> bool { true }

    #[test]
    fn allows_only_wss_on_webex_hosts() {
        assert!(ws_host_allowed(&u("wss://mercury-connection-a.wbx2.com/v1/apps/wx2/registrations/x/messages?token=1")));
        assert!(ws_host_allowed(&u("wss://X.WEBEX.COM/a")));
        assert!(!ws_host_allowed(&u("ws://mercury-connection-a.wbx2.com/a")));
        assert!(!ws_host_allowed(&u("https://mercury-connection-a.wbx2.com/a")));
        assert!(!ws_host_allowed(&u("wss://wbx2.com/a")));
        assert!(!ws_host_allowed(&u("wss://evilwbx2.com/a")));
        assert!(!ws_host_allowed(&u("wss://a.wbx2.com.evil.org/a")));
        assert!(!ws_host_allowed(&u("wss://user:pw@a.wbx2.com/a")));
        assert!(!ws_host_allowed(&u("wss://127.0.0.1/a")));
    }

    #[test]
    fn close_codes_and_reasons_stay_valid() {
        assert_eq!(close_code(None), 1000);
        assert_eq!(close_code(Some(1000)), 1000);
        assert_eq!(close_code(Some(3050)), 3050);
        assert_eq!(close_code(Some(1006)), 1000);
        assert_eq!(close_code(Some(5000)), 1000);
        assert_eq!(short_reason(&"ä".repeat(100)).len(), 122);
    }

    /// Runs the relay against a url and collects its events.
    fn start(url: String) -> (mpsc::UnboundedSender<Cmd>, mpsc::UnboundedReceiver<WsEvent>) {
        let (tx, rx) = mpsc::unbounded_channel();
        let (etx, erx) = mpsc::unbounded_channel();
        tokio::spawn(run_socket("s1".into(), url, vec![], any_host, rx, move |e| {
            let _ = etx.send(e);
        }));
        (tx, erx)
    }

    async fn next(rx: &mut mpsc::UnboundedReceiver<WsEvent>) -> WsEvent {
        tokio::time::timeout(Duration::from_secs(10), rx.recv()).await.expect("event in time").expect("event")
    }

    #[tokio::test]
    async fn refuses_a_host_outside_the_list() {
        let (tx, rx) = mpsc::unbounded_channel::<Cmd>();
        let (etx, mut erx) = mpsc::unbounded_channel();
        run_socket("s1".into(), "wss://example.com/x".into(), vec![], ws_host_allowed, rx, move |e| {
            let _ = etx.send(e);
        })
        .await;
        drop(tx);
        assert_eq!(next(&mut erx).await.data.as_deref(), Some("host not allowed"));
        assert_eq!(next(&mut erx).await.code, Some(1006));
    }

    #[tokio::test]
    async fn relays_frames_without_origin_and_passes_the_close_code() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let seen_origin = Arc::new(Mutex::new(None::<bool>));
        let seen = seen_origin.clone();
        tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            let cb = move |req: &Request, res: Response| {
                *seen.lock().unwrap() = Some(req.headers().contains_key("origin"));
                Ok(res)
            };
            let mut ws = tokio_tungstenite::accept_hdr_async(tcp, cb).await.unwrap();
            // Echo the first text frame, send a binary frame, then close with 4401.
            if let Some(Ok(Message::Text(t))) = ws.next().await {
                ws.send(Message::Text(t)).await.unwrap();
            }
            ws.send(Message::Binary(vec![1u8, 2, 3].into())).await.unwrap();
            ws.close(Some(CloseFrame { code: CloseCode::from(4401), reason: "auth".into() })).await.unwrap();
            while ws.next().await.is_some() {}
        });
        let (tx, mut rx) = start(format!("ws://{addr}/socket?token=secret"));
        assert_eq!(next(&mut rx).await.kind, "open");
        tx.send(Cmd::Text("{\"type\":\"authorization\"}".into())).unwrap();
        let echo = next(&mut rx).await;
        assert_eq!((echo.kind, echo.data.as_deref()), ("text", Some("{\"type\":\"authorization\"}")));
        let bin = next(&mut rx).await;
        assert_eq!((bin.kind, bin.data.as_deref()), ("binary", Some("AQID")));
        let close = next(&mut rx).await;
        assert_eq!((close.kind, close.code, close.reason.as_deref()), ("close", Some(4401), Some("auth")));
        assert_eq!(*seen_origin.lock().unwrap(), Some(false));
    }

    #[tokio::test]
    async fn a_refused_handshake_gives_the_status_and_1006() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut tcp, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 2048];
            let _ = tokio::io::AsyncReadExt::read(&mut tcp, &mut buf).await;
            tcp.write_all(b"HTTP/1.1 400 Bad Request\r\ncontent-length: 0\r\n\r\n").await.unwrap();
        });
        let (_tx, mut rx) = start(format!("ws://{addr}/socket?token=secret"));
        let err = next(&mut rx).await;
        assert_eq!((err.kind, err.data.as_deref()), ("error", Some("http 400")));
        assert_eq!(next(&mut rx).await.code, Some(1006));
    }

    #[tokio::test]
    async fn a_close_while_connecting_ends_with_1006() {
        // The server accepts the TCP connection and never answers the handshake.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let hold = tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            tokio::time::sleep(Duration::from_secs(30)).await;
            drop(tcp);
        });
        let (tx, mut rx) = start(format!("ws://{addr}/socket"));
        tokio::time::sleep(Duration::from_millis(100)).await;
        tx.send(Cmd::Close(1000, "Done".into())).unwrap();
        let close = next(&mut rx).await;
        assert_eq!((close.kind, close.code), ("close", Some(1006)));
        hold.abort();
    }

    #[tokio::test]
    async fn a_server_close_reaches_the_ui_even_when_the_tcp_stays_open() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let hold = tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            let mut ws = tokio_tungstenite::accept_async(tcp).await.unwrap();
            // Send a close frame with the raw sink and never end the TCP stream.
            ws.send(Message::Close(Some(CloseFrame { code: CloseCode::from(4000), reason: "bye".into() }))).await.unwrap();
            tokio::time::sleep(Duration::from_secs(30)).await;
            drop(ws);
        });
        let (_tx, mut rx) = start(format!("ws://{addr}/socket"));
        assert_eq!(next(&mut rx).await.kind, "open");
        let close = next(&mut rx).await;
        assert_eq!((close.kind, close.code), ("close", Some(4000)));
        hold.abort();
    }

    #[tokio::test]
    async fn a_local_close_sends_the_code_to_the_server() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let (ctx, mut crx) = mpsc::unbounded_channel();
        tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            let mut ws = tokio_tungstenite::accept_async(tcp).await.unwrap();
            while let Some(Ok(m)) = ws.next().await {
                if let Message::Close(f) = m {
                    let _ = ctx.send(f.map(|f| u16::from(f.code)));
                }
            }
        });
        let (tx, mut rx) = start(format!("ws://{addr}/socket"));
        assert_eq!(next(&mut rx).await.kind, "open");
        tx.send(Cmd::Close(3050, "Done".into())).unwrap();
        let close = next(&mut rx).await;
        assert_eq!((close.kind, close.code), ("close", Some(3050)));
        assert_eq!(crx.recv().await, Some(Some(3050)));
    }
}
