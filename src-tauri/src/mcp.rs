//! The MCP server inside the app. The crate rustyex-mcp holds the server. This file connects it
//! to the engine, the settings, the credential store, the Mac calendar and the approval dialog.

use crate::calendar::{self, CalendarAccess};
use crate::state::AppState;
use async_trait::async_trait;
use chrono::{DateTime, Utc};
use rustyex_core::{Engine, auth, settings::Settings};
use rustyex_mcp::{
    ActivityEntry, ActivityLog, ApprovalRequest, CalendarAnswer, CalendarItem, Core, Decision, Host,
    RunningServer, TokenManager, TokenStore, ToolMode, mode_from_settings,
};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

/// The user has this long to answer an approval request.
pub const APPROVAL_TIMEOUT: Duration = Duration::from_secs(120);

/// Stores the token like the other secrets, in the keychain of a release build.
struct CredentialTokenStore;

impl TokenStore for CredentialTokenStore {
    fn load(&self) -> Result<Option<String>, String> {
        auth::load_mcp_token().map_err(|e| e.to_string())
    }

    fn save(&self, token: &str) -> Result<(), String> {
        auth::save_mcp_token(token).map_err(|e| e.to_string())
    }
}

/// Approval requests that wait for an answer.
#[derive(Default)]
pub struct Approvals {
    pending: Mutex<HashMap<String, oneshot::Sender<bool>>>,
}

impl Approvals {
    fn open(&self, id: &str) -> oneshot::Receiver<bool> {
        let (tx, rx) = oneshot::channel();
        self.pending.lock().unwrap().insert(id.to_string(), tx);
        rx
    }

    /// Gives the answer of the user. False when no request waits for this id.
    pub fn answer(&self, id: &str, allow: bool) -> bool {
        match self.pending.lock().unwrap().remove(id) {
            Some(tx) => tx.send(allow).is_ok(),
            None => false,
        }
    }

    fn forget(&self, id: &str) {
        self.pending.lock().unwrap().remove(id);
    }

    /// Denies every request that waits. The app calls it before the server stops or the token changes.
    pub fn deny_all(&self) {
        let all: Vec<_> = self.pending.lock().unwrap().drain().collect();
        for (_, tx) in all {
            let _ = tx.send(false);
        }
    }
}

/// Closes the dialog of a request when the wait ends for any reason, also when the future is dropped.
struct PendingGuard {
    app: AppHandle,
    approvals: Arc<Approvals>,
    id: String,
}

impl Drop for PendingGuard {
    fn drop(&mut self) {
        self.approvals.forget(&self.id);
        emit(&self.app, McpEvent::ApprovalClosed { id: self.id.clone() });
    }
}

/// What the window gets from the server.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum McpEvent {
    Approval { request: ApprovalRequest },
    ApprovalClosed { id: String },
    Activity { entry: ActivityEntry },
    Status { status: McpStatus },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    pub error: Option<String>,
    pub url: String,
    /// The executable that agents start for the stdio bridge.
    pub exe_path: String,
}

fn emit(app: &AppHandle, event: McpEvent) {
    let _ = app.emit("mcp-event", event);
}

struct AppHost {
    app: AppHandle,
    approvals: Arc<Approvals>,
}

#[async_trait]
impl Host for AppHost {
    async fn engine(&self) -> Option<Arc<Engine>> {
        let state = self.app.state::<AppState>();
        state.engine.read().await.clone()
    }

    fn mode(&self, tool: &str) -> ToolMode {
        // A settings file that cannot be read turns every tool off.
        match Settings::load() {
            Ok(settings) => mode_from_settings(&settings.mcp_tools, tool),
            Err(e) => {
                tracing::warn!("MCP tool mode: {e}");
                ToolMode::Off
            }
        }
    }

    async fn approve(&self, request: ApprovalRequest) -> Decision {
        let id = request.id.clone();
        let answer = self.approvals.open(&id);
        let _guard = PendingGuard {
            app: self.app.clone(),
            approvals: self.approvals.clone(),
            id,
        };
        emit(&self.app, McpEvent::Approval { request });
        // The window may be hidden. The user must see the question.
        crate::notify::show_window(&self.app);
        match tokio::time::timeout(APPROVAL_TIMEOUT, answer).await {
            Ok(Ok(true)) => Decision::Approved,
            Ok(_) => Decision::Denied,
            Err(_) => Decision::TimedOut,
        }
    }

    async fn calendar(&self, from: DateTime<Utc>, to: DateTime<Utc>) -> CalendarAnswer {
        if calendar::access() != CalendarAccess::Granted {
            return CalendarAnswer::NotAllowed;
        }
        let (f, t) = (from.timestamp() as f64, to.timestamp() as f64);
        let events = tokio::task::spawn_blocking(move || calendar::all_events(f, t))
            .await
            .unwrap_or_default();
        CalendarAnswer::Events(
            events
                .into_iter()
                .filter_map(|e| {
                    Some(CalendarItem {
                        title: e.title,
                        start: DateTime::parse_from_rfc3339(&e.start).ok()?.with_timezone(&Utc),
                        end: DateTime::parse_from_rfc3339(&e.end).ok()?.with_timezone(&Utc),
                        calendar: e.calendar,
                        join_url: (!e.join_url.is_empty()).then_some(e.join_url),
                    })
                })
                .collect(),
        )
    }
}

/// The OAuth login listens on these ports.
const OAUTH_PORTS: std::ops::RangeInclusive<u16> = 47821..=47823;

/// The server needs a port from 1024 up that the login does not use. The UI checks the same rule,
/// but the settings file can hold any number.
pub fn check_port(port: u16) -> Result<(), String> {
    if port < 1024 || OAUTH_PORTS.contains(&port) {
        return Err(format!("Port {port} is not allowed. Use a port from 1024 to 65535 that is not 47821 to 47823."));
    }
    Ok(())
}

/// The state of the MCP server. Tauri manages one.
pub struct McpState {
    app: AppHandle,
    pub tokens: Arc<TokenManager>,
    pub log: Arc<ActivityLog>,
    pub approvals: Arc<Approvals>,
    core: Arc<Core>,
    server: tokio::sync::Mutex<Option<RunningServer>>,
    error: Mutex<Option<String>>,
}

impl McpState {
    pub fn new(app: &AppHandle) -> Self {
        let approvals = Arc::new(Approvals::default());
        let log = Arc::new(ActivityLog::new());
        let handle = app.clone();
        log.set_listener(move |entry| emit(&handle, McpEvent::Activity { entry: entry.clone() }));
        let host = Arc::new(AppHost {
            app: app.clone(),
            approvals: approvals.clone(),
        });
        Self {
            app: app.clone(),
            tokens: Arc::new(TokenManager::new(Arc::new(CredentialTokenStore))),
            core: Arc::new(Core::new(host, log.clone())),
            log,
            approvals,
            server: tokio::sync::Mutex::new(None),
            error: Mutex::new(None),
        }
    }

    pub async fn status(&self, settings: &Settings) -> McpStatus {
        let running = self.server.lock().await.is_some();
        McpStatus {
            enabled: settings.mcp_enabled,
            running,
            port: settings.mcp_port,
            error: self.error.lock().unwrap().clone(),
            url: format!("http://127.0.0.1:{}{}", settings.mcp_port, rustyex_mcp::ENDPOINT_PATH),
            exe_path: std::env::current_exe()
                .map(|p| p.display().to_string())
                .unwrap_or_default(),
        }
    }

    /// Starts, restarts or stops the server to match the settings.
    pub async fn apply(&self, settings: &Settings) -> McpStatus {
        // A dialog of the old server must not run a call after the server is gone.
        self.approvals.deny_all();
        {
            let mut slot = self.server.lock().await;
            if let Some(old) = slot.take() {
                old.stop().await;
            }
            *self.error.lock().unwrap() = None;
            if settings.mcp_enabled {
                let started = match (check_port(settings.mcp_port), self.tokens.get_or_create()) {
                    (Err(e), _) => Err(e),
                    (_, Ok(_)) => rustyex_mcp::serve(self.core.clone(), self.tokens.clone(), settings.mcp_port).await,
                    (_, Err(e)) => Err(format!("The token is not available. {e}")),
                };
                match started {
                    Ok(server) => *slot = Some(server),
                    Err(e) => {
                        tracing::warn!("MCP server did not start: {e}");
                        *self.error.lock().unwrap() = Some(e);
                    }
                }
            }
        }
        let status = self.status(settings).await;
        emit(&self.app, McpEvent::Status { status: status.clone() });
        status
    }
}

/// True when the program was started as the stdio bridge.
pub fn is_bridge_invocation(args: &[String]) -> bool {
    args.iter().any(|a| a == "--mcp-stdio")
}

/// Port and token of the bridge. The flag --port wins over RUSTYEX_MCP_PORT.
pub fn bridge_settings(
    args: &[String],
    env_port: Option<String>,
    env_token: Option<String>,
) -> Result<(u16, String), String> {
    let mut port = env_port;
    let mut it = args.iter();
    while let Some(a) = it.next() {
        if a == "--port" {
            port = it.next().cloned();
        } else if let Some(v) = a.strip_prefix("--port=") {
            port = Some(v.to_string());
        }
    }
    let port = match port {
        Some(p) => p
            .trim()
            .parse::<u16>()
            .map_err(|_| format!("The port \"{p}\" is not a number from 1 to 65535."))?,
        None => rustyex_mcp::DEFAULT_PORT,
    };
    let token = env_token
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .ok_or("The environment variable RUSTYEX_MCP_TOKEN is not set. Copy the token from Settings, Integrations.")?;
    Ok((port, token))
}

/// The stdio bridge. It writes only protocol lines to stdout. Returns the exit code.
pub fn run_mcp_bridge(args: &[String]) -> i32 {
    let (port, token) = match bridge_settings(
        args,
        std::env::var("RUSTYEX_MCP_PORT").ok(),
        std::env::var("RUSTYEX_MCP_TOKEN").ok(),
    ) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("rustyex mcp bridge: {e}");
            return 2;
        }
    };
    let runtime = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(r) => r,
        Err(e) => {
            eprintln!("rustyex mcp bridge: {e}");
            return 1;
        }
    };
    let cfg = rustyex_mcp::bridge::BridgeConfig::local(port, token);
    let result = runtime.block_on(rustyex_mcp::bridge::run(
        cfg,
        tokio::io::BufReader::new(tokio::io::stdin()),
        tokio::io::stdout(),
    ));
    match result {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("rustyex mcp bridge: {e}");
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn the_server_port_has_limits() {
        assert!(check_port(47830).is_ok());
        assert!(check_port(1024).is_ok());
        assert!(check_port(0).is_err());
        assert!(check_port(80).is_err());
        assert!(check_port(47821).is_err());
        assert!(check_port(47823).is_err());
    }

    #[test]
    fn the_bridge_flag_is_found() {
        assert!(is_bridge_invocation(&s(&["app", "--mcp-stdio"])));
        assert!(!is_bridge_invocation(&s(&["app"])));
    }

    #[test]
    fn bridge_settings_read_flag_env_and_default() {
        let tok = Some("rxmcp_x".to_string());
        assert_eq!(
            bridge_settings(&s(&["--mcp-stdio"]), None, tok.clone()).unwrap(),
            (rustyex_mcp::DEFAULT_PORT, "rxmcp_x".into())
        );
        assert_eq!(
            bridge_settings(&s(&["--mcp-stdio"]), Some("5000".into()), tok.clone()).unwrap().0,
            5000
        );
        assert_eq!(
            bridge_settings(&s(&["--mcp-stdio", "--port", "6000"]), Some("5000".into()), tok.clone())
                .unwrap()
                .0,
            6000
        );
        assert_eq!(
            bridge_settings(&s(&["--port=7000"]), None, tok.clone()).unwrap().0,
            7000
        );
    }

    #[test]
    fn bridge_settings_refuse_bad_input() {
        let tok = Some("rxmcp_x".to_string());
        assert!(bridge_settings(&s(&["--port", "abc"]), None, tok.clone()).is_err());
        assert!(bridge_settings(&s(&["--port", "70000"]), None, tok).is_err());
        assert!(bridge_settings(&s(&[]), None, None).is_err());
        assert!(bridge_settings(&s(&[]), None, Some("  ".into())).is_err());
    }

    #[test]
    fn an_answer_reaches_the_waiting_request_once() {
        let a = Approvals::default();
        let mut rx = a.open("x");
        assert!(a.answer("x", true));
        assert!(rx.try_recv().unwrap());
        assert!(!a.answer("x", true));
        assert!(!a.answer("unknown", false));
    }

    #[test]
    fn deny_all_refuses_every_waiting_request() {
        let a = Approvals::default();
        let mut one = a.open("one");
        let mut two = a.open("two");
        a.deny_all();
        assert!(!one.try_recv().unwrap());
        assert!(!two.try_recv().unwrap());
        assert!(!a.answer("one", true));
    }

    #[test]
    fn a_forgotten_request_cannot_be_answered() {
        let a = Approvals::default();
        let _rx = a.open("x");
        a.forget("x");
        assert!(!a.answer("x", true));
    }

    #[test]
    fn events_use_a_kind_tag() {
        let v = serde_json::to_value(McpEvent::ApprovalClosed { id: "a".into() }).unwrap();
        assert_eq!(v, serde_json::json!({"kind": "approvalClosed", "id": "a"}));
    }
}
