// Types of the MCP server area. Mirrors the Rust types in crates/rustyex-mcp and src-tauri/src/mcp.rs. Change both together.

/** What happens when an agent calls a tool. "ask" shows a dialog each time. */
export type McpToolMode = "ask" | "allow" | "off";

export interface McpStatus {
  enabled: boolean;
  /** The listener runs. */
  running: boolean;
  port: number;
  /** Why the server did not start, for example a port in use. */
  error: string | null;
  url: string;
  /** The program that agents start for the stdio bridge. */
  exePath: string;
}

export interface McpToolInfo {
  name: string;
  description: string;
  /** The tool changes something in Webex. */
  write: boolean;
  defaultMode: McpToolMode;
  mode: McpToolMode;
}

export type McpOutcome = "ok" | "error" | "denied" | "off";

export interface McpActivityEntry {
  id: number;
  /** RFC 3339. */
  time: string;
  tool: string;
  arguments: unknown;
  outcome: McpOutcome;
  result: string;
}

export interface McpApprovalLine { label: string; value: string }

/** A call that waits for the answer of the user. */
export interface McpApprovalRequest {
  id: string;
  tool: string;
  title: string;
  lines: McpApprovalLine[];
  arguments: unknown;
}

export type McpEvent =
  | { kind: "approval"; request: McpApprovalRequest }
  | { kind: "approvalClosed"; id: string }
  | { kind: "activity"; entry: McpActivityEntry }
  | { kind: "status"; status: McpStatus };
