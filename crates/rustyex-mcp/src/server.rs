//! The MCP server. It serves the tools over streamable HTTP on 127.0.0.1 and checks a bearer token.

use crate::policy::{TOOLS, ToolMode};
use crate::token::{TokenManager, bearer_of};
use crate::tools::{Core, tool_schema};
use axum::extract::{Request, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation,
    ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
    ToolAnnotations,
};
use rmcp::service::{RequestContext, RoleServer};
use rmcp::transport::streamable_http_server::session::never::NeverSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, ServerHandler};
use std::net::SocketAddr;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

const INSTRUCTIONS: &str = "These tools give access to the Webex account of the user through the rustyex app. \
Read tools return data of the user. Write tools change things in Webex. The user can approve each write call in the app, \
so a call can take a while or fail with a denial. Never retry a denied call. \
Times use RFC 3339. Ask the user when a time zone is unclear.";

/// The handler that rmcp calls.
#[derive(Clone)]
pub struct McpServer {
    core: Arc<Core>,
}

impl McpServer {
    pub fn new(core: Arc<Core>) -> Self {
        Self { core }
    }

    /// The tools that are not off.
    pub fn tools(&self) -> Vec<Tool> {
        TOOLS
            .iter()
            .filter(|t| self.core.host.mode(t.name) != ToolMode::Off)
            .map(|t| {
                let schema = match tool_schema(t.name) {
                    serde_json::Value::Object(m) => m,
                    _ => serde_json::Map::new(),
                };
                Tool::new(t.name, t.description, Arc::new(schema)).with_annotations(
                    ToolAnnotations::new()
                        .read_only(!t.write)
                        .destructive(t.name == "cancel_meeting")
                        .open_world(true),
                )
            })
            .collect()
    }
}

impl ServerHandler for McpServer {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::new("rustyex", env!("CARGO_PKG_VERSION")))
            .with_instructions(INSTRUCTIONS)
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        Ok(ListToolsResult::with_all_items(self.tools()))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let args = request.arguments.unwrap_or_default();
        // The token of the context fires when the agent drops or cancels the request.
        let result = match self.core.call_with(&request.name, args, Some(&context.ct)).await {
            Ok(value) => CallToolResult::structured(value),
            Err(e) => CallToolResult::error(vec![ContentBlock::text(e.message)]),
        };
        Ok(result.into())
    }
}

/// A server that runs. Call `stop` to end it.
pub struct RunningServer {
    pub addr: SocketAddr,
    cancel: CancellationToken,
    task: tokio::task::JoinHandle<()>,
}

impl RunningServer {
    pub async fn stop(self) {
        self.cancel.cancel();
        let _ = self.task.await;
    }
}

/// Answers 401 unless the request has the right bearer token.
async fn require_token(State(tokens): State<Arc<TokenManager>>, req: Request, next: Next) -> Response {
    let ok = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(bearer_of)
        .is_some_and(|t| tokens.verify(t));
    if !ok {
        let mut res = (StatusCode::UNAUTHORIZED, "Missing or wrong bearer token.").into_response();
        res.headers_mut()
            .insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer realm=\"rustyex\""));
        return res;
    }
    next.run(req).await
}

/// Starts the server on 127.0.0.1. Port 0 picks a free port.
pub async fn serve(core: Arc<Core>, tokens: Arc<TokenManager>, port: u16) -> Result<RunningServer, String> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Port {port} is not available. {e}"))?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    let cancel = CancellationToken::new();
    let server = McpServer::new(core);
    // No sessions. Each request stands alone. This works for all protocol versions.
    let service = StreamableHttpService::new(
        move || Ok(server.clone()),
        Arc::new(NeverSessionManager::default()),
        StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true)
            .with_sse_keep_alive(None)
            .with_cancellation_token(cancel.child_token()),
    );
    let router = axum::Router::new()
        .route_service(crate::ENDPOINT_PATH, service)
        .layer(middleware::from_fn_with_state(tokens, require_token));
    let stop = cancel.clone();
    let task = tokio::spawn(async move {
        let result = axum::serve(listener, router)
            .with_graceful_shutdown(async move { stop.cancelled_owned().await })
            .await;
        if let Err(e) = result {
            tracing::warn!("the MCP server ended with an error: {e}");
        }
    });
    tracing::info!("MCP server listens on {addr}");
    Ok(RunningServer { addr, cancel, task })
}
