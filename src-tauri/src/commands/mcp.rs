//! Commands of the MCP server. The settings tab Integrations uses them.

use super::{CmdResult, err};
use crate::mcp::{McpState, McpStatus};
use rustyex_core::settings::Settings;
use rustyex_mcp::{ActivityEntry, TOOLS, ToolMode, mode_from_settings};
use serde::Serialize;
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolInfo {
    pub name: &'static str,
    pub description: &'static str,
    pub write: bool,
    pub default_mode: ToolMode,
    pub mode: ToolMode,
}

#[tauri::command]
pub async fn mcp_status(state: State<'_, McpState>) -> CmdResult<McpStatus> {
    let settings = Settings::load().map_err(err)?;
    Ok(state.status(&settings).await)
}

/// Starts, restarts or stops the server to match the saved settings.
#[tauri::command]
pub async fn mcp_apply(state: State<'_, McpState>) -> CmdResult<McpStatus> {
    let settings = Settings::load().map_err(err)?;
    Ok(state.apply(&settings).await)
}

/// The token. Creates it on first use.
#[tauri::command]
pub fn mcp_token(state: State<'_, McpState>) -> CmdResult<String> {
    state.tokens.get_or_create()
}

/// Makes a new token. The old one stops working at once.
#[tauri::command]
pub fn mcp_regenerate_token(state: State<'_, McpState>) -> CmdResult<String> {
    // Requests that wait for an answer came in with the old token.
    state.approvals.deny_all();
    state.tokens.regenerate()
}

#[tauri::command]
pub fn mcp_tools() -> CmdResult<Vec<McpToolInfo>> {
    let settings = Settings::load().map_err(err)?;
    Ok(TOOLS
        .iter()
        .map(|t| McpToolInfo {
            name: t.name,
            description: t.description,
            write: t.write,
            default_mode: t.default_mode(),
            mode: mode_from_settings(&settings.mcp_tools, t.name),
        })
        .collect())
}

#[tauri::command]
pub fn mcp_activity(state: State<'_, McpState>) -> Vec<ActivityEntry> {
    state.log.list()
}

#[tauri::command]
pub fn mcp_clear_activity(state: State<'_, McpState>) {
    state.log.clear();
}

/// The answer of the user to an approval request.
#[tauri::command]
pub fn mcp_approval_respond(state: State<'_, McpState>, id: String, allow: bool) -> bool {
    state.approvals.answer(&id, allow)
}
