//! MCP server for rustyex. AI agents work with Webex through it.
//!
//! The server speaks the Model Context Protocol over streamable HTTP on 127.0.0.1.
//! The tools reuse the engine of rustyex-core. This crate holds no Webex API code.
//! The app implements `Host` and starts the server. The stdio bridge lets agents start
//! the app as a command and talk to the running server.

pub mod bridge;
pub mod freetime;
pub mod log;
pub mod policy;
pub mod server;
pub mod token;
#[cfg(test)]
mod tests;
mod tools;

pub use log::{ActivityEntry, ActivityLog, Outcome};
pub use policy::{TOOLS, ToolMode, ToolSpec, mode_from_settings};
pub use server::{McpServer, RunningServer, serve};
pub use token::{MemoryTokenStore, TokenManager, TokenStore};
pub use tools::{Core, ToolError, ToolErrorKind, tool_schema};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use rustyex_core::Engine;
use serde::Serialize;
use std::sync::Arc;

/// The default port of the server. The OAuth login uses 47821 to 47823, so the server stays off those ports.
pub const DEFAULT_PORT: u16 = 47830;
/// The path of the endpoint.
pub const ENDPOINT_PATH: &str = "/mcp";

/// One line of an approval request, such as "To: Project Alpha".
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ApprovalLine {
    pub label: String,
    pub value: String,
}

/// What the user sees before a tool runs.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRequest {
    pub id: String,
    pub tool: String,
    /// One sentence that names the action.
    pub title: String,
    pub lines: Vec<ApprovalLine>,
    /// The exact arguments of the call.
    pub arguments: serde_json::Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Approved,
    Denied,
    /// The user did not answer in time.
    TimedOut,
}

/// An event of the Mac calendar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarItem {
    pub title: String,
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub calendar: String,
    pub join_url: Option<String>,
}

pub enum CalendarAnswer {
    /// The user did not allow rustyex to read the calendar.
    NotAllowed,
    Events(Vec<CalendarItem>),
}

/// What the server needs from the app.
#[async_trait]
pub trait Host: Send + Sync {
    /// The engine of the logged in account. `None` while the user is logged out.
    async fn engine(&self) -> Option<Arc<Engine>>;
    /// The mode of a tool. The app reads it from the settings on each call.
    fn mode(&self, tool: &str) -> ToolMode;
    /// Asks the user. Returns when the user answers or the time ends.
    async fn approve(&self, request: ApprovalRequest) -> Decision;
    /// All events of the Mac calendar in a range. Never asks for the permission.
    async fn calendar(&self, from: DateTime<Utc>, to: DateTime<Utc>) -> CalendarAnswer;
    /// Offset of the local time zone from UTC in minutes.
    fn utc_offset_minutes(&self) -> i32 {
        use chrono::Offset;
        chrono::Local::now().offset().fix().local_minus_utc() / 60
    }
}
