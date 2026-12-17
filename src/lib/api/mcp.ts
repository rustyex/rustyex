// Commands of the MCP server. The mock in ../mock/mcp.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { McpActivityEntry, McpEvent, McpStatus, McpToolInfo } from "../types";
import { mockOnMcpEvent } from "../mock/mcp";
import { isTauri } from "./tauri";

export const mcpApi = {
  mcpStatus: () => invoke<McpStatus>("mcp_status"),
  /** Starts, restarts or stops the server to match the saved settings. */
  mcpApply: () => invoke<McpStatus>("mcp_apply"),
  /** The token. The app creates it on first use. */
  mcpToken: () => invoke<string>("mcp_token"),
  /** Makes a new token. The old one stops working at once. */
  mcpRegenerateToken: () => invoke<string>("mcp_regenerate_token"),
  mcpTools: () => invoke<McpToolInfo[]>("mcp_tools"),
  mcpActivity: () => invoke<McpActivityEntry[]>("mcp_activity"),
  mcpClearActivity: () => invoke<void>("mcp_clear_activity"),
  /** The answer of the user to an approval request. */
  mcpApprovalRespond: (id: string, allow: boolean) => invoke<boolean>("mcp_approval_respond", { id, allow }),
};

export type McpApi = typeof mcpApi;

/** The event channel of the server. In a plain browser the mock emits the events. */
export function onMcpEvent(handler: (e: McpEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return mockOnMcpEvent(handler);
  return listen<McpEvent>("mcp-event", (e) => handler(e.payload));
}
