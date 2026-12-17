// Pure helpers of the MCP settings tab. Config snippets for agents, ports, tokens and the activity log.
import type { McpActivityEntry, McpOutcome, McpToolMode } from "./types";

export const DEFAULT_MCP_PORT = 47830;
export const MIN_MCP_PORT = 1024;
export const MAX_MCP_PORT = 65535;

export interface McpEndpoint {
  port: number;
  token: string;
  /** The program that agents start for the stdio bridge. */
  exePath: string;
}

export const endpointUrl = (port: number) => "http://127.0.0.1:" + port + "/mcp";

/** Entry for claude_desktop_config.json. Claude Desktop starts the app as a command. */
export function claudeDesktopConfig(e: McpEndpoint): string {
  return JSON.stringify({
    mcpServers: {
      rustyex: {
        command: e.exePath,
        args: ["--mcp-stdio", "--port", String(e.port)],
        env: { RUSTYEX_MCP_TOKEN: e.token },
      },
    },
  }, null, 2);
}

/** Entry for .mcp.json of Claude Code. Claude Code talks to the server over HTTP. */
export function claudeCodeConfig(e: McpEndpoint): string {
  return JSON.stringify({
    mcpServers: {
      rustyex: {
        type: "http",
        url: endpointUrl(e.port),
        headers: { Authorization: "Bearer " + e.token },
      },
    },
  }, null, 2);
}

/** The same server added with the command line of Claude Code. */
export function claudeCodeCommand(e: McpEndpoint): string {
  return 'claude mcp add --transport http rustyex ' + endpointUrl(e.port) + ' --header "Authorization: Bearer ' + e.token + '"';
}

/** The first 10 characters and dots. */
export function maskToken(token: string): string {
  return token ? token.slice(0, 10) + "•".repeat(12) : "";
}

/** The login callback uses these ports, so the MCP server must not take them. */
export const LOGIN_PORTS = [47821, 47822, 47823];

/** A port from text. Returns null when the text is not a port from 1024 to 65535, or when it is a login port. */
export function parsePort(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  if (LOGIN_PORTS.includes(n)) return null;
  return n >= MIN_MCP_PORT && n <= MAX_MCP_PORT ? n : null;
}

export const MODE_LABELS: Record<McpToolMode, string> = {
  ask: "Ask every time",
  allow: "Always allow",
  off: "Off",
};

/** The mode of a tool from the settings map. A missing or unknown value gives the default. */
export function toolMode(map: Record<string, string> | undefined, tool: string, write: boolean): McpToolMode {
  const v = map?.[tool];
  return v === "ask" || v === "allow" || v === "off" ? v : write ? "ask" : "allow";
}

export const OUTCOME_LABELS: Record<McpOutcome, string> = {
  ok: "Done",
  error: "Error",
  denied: "Denied",
  off: "Off",
};

/** The arguments on one line, cut at max characters. */
export function argsPreview(args: unknown, max = 140): string {
  let text: string;
  try { text = JSON.stringify(args ?? {}); } catch { text = String(args); }
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/** Adds a new entry at the front. An entry with a known id replaces the old one. The list keeps at most max entries. */
export function addActivity(list: McpActivityEntry[], entry: McpActivityEntry, max = 300): McpActivityEntry[] {
  const rest = list.filter((e) => e.id !== entry.id);
  return [entry, ...rest].slice(0, max);
}
