// Mock of the MCP server for demo mode. Same shape as ../api/mcp.ts.
// It keeps the settings of the demo, makes a fake token and lets a button open the approval dialog.
import type { McpApi } from "../api/mcp";
import type { McpActivityEntry, McpApprovalRequest, McpEvent, McpStatus, McpToolInfo, McpToolMode } from "../types";
import { delay, state } from "./core";

const listeners = new Set<(e: McpEvent) => void>();
const emit = (e: McpEvent) => listeners.forEach((l) => l(e));

export function mockOnMcpEvent(handler: (e: McpEvent) => void): Promise<() => void> {
  listeners.add(handler);
  return Promise.resolve(() => { listeners.delete(handler); });
}

const CATALOG: { name: string; description: string; write: boolean }[] = [
  { name: "list_spaces", description: "List the Webex spaces of the user, newest activity first. Can filter by title.", write: false },
  { name: "read_messages", description: "Read the recent messages of one space. Returns the oldest first.", write: false },
  { name: "search_messages", description: "Search the cached messages of the user with full text search.", write: false },
  { name: "list_people", description: "Search people in the Webex directory by name or email.", write: false },
  { name: "get_person", description: "Look up one person by id or email.", write: false },
  { name: "list_meetings", description: "List the Webex meetings of the user in a time range.", write: false },
  { name: "get_meeting", description: "Get one Webex meeting by id.", write: false },
  { name: "list_calendar_events", description: "List events of the Mac calendar in a time range. Works only when the user allowed calendar access.", write: false },
  { name: "find_free_time", description: "Find free time slots. Uses the Webex meetings and the Mac calendar of the user. Cannot see the calendars of other people.", write: false },
  { name: "send_message", description: "Send a message to a space or to one person.", write: true },
  { name: "schedule_meeting", description: "Schedule a new Webex meeting.", write: true },
  { name: "update_meeting", description: "Change the title, time, agenda or time zone of a Webex meeting.", write: true },
  { name: "cancel_meeting", description: "Cancel a Webex meeting.", write: true },
];

let token = "";
const newToken = () => "rxmcp_" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");

const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
let seq = 3;
const activity: McpActivityEntry[] = [
  { id: 3, time: ago(2), tool: "send_message", arguments: { space_id: "demo-space", markdown: "Notes are in the shared folder." }, outcome: "ok", result: '{"sent":true,"messageId":"m-demo-1"}' },
  { id: 2, time: ago(6), tool: "find_free_time", arguments: { from: "2026-12-21T00:00:00Z", to: "2026-12-23T00:00:00Z", duration_minutes: 45 }, outcome: "ok", result: '{"slots":[{"start":"2026-12-21T09:00:00+00:00","end":"2026-12-21T11:30:00+00:00"}]}' },
  { id: 1, time: ago(7), tool: "cancel_meeting", arguments: { meeting_id: "mt-4" }, outcome: "denied", result: "The user denied this action in rustyex." },
];

const port = () => state.settings.mcpPort ?? 47830;
const mode = (name: string, write: boolean): McpToolMode => {
  const v = state.settings.mcpTools?.[name];
  return v === "ask" || v === "allow" || v === "off" ? v : write ? "ask" : "allow";
};
const status = (): McpStatus => ({
  enabled: !!state.settings.mcpEnabled,
  running: !!state.settings.mcpEnabled,
  port: port(),
  error: null,
  url: "http://127.0.0.1:" + port() + "/mcp",
  exePath: "/Applications/rustyex.app/Contents/MacOS/rustyex",
});

function log(tool: string, args: unknown, outcome: McpActivityEntry["outcome"], result: string) {
  const entry = { id: ++seq, time: new Date().toISOString(), tool, arguments: args, outcome, result };
  activity.unshift(entry);
  emit({ kind: "activity", entry });
}

const waiting = new Map<string, McpApprovalRequest>();

/** Opens the approval dialog with a sample request. The demo uses it. */
export function mockMcpDemoApproval() {
  const id = "demo-" + ++seq;
  const request: McpApprovalRequest = {
    id,
    tool: "schedule_meeting",
    title: "An AI agent wants to schedule a meeting.",
    lines: [
      { label: "Title", value: "Planning for the launch" },
      { label: "Start", value: "Mon 21 Dec 2026 10:00 UTC+01:00" },
      { label: "End", value: "Mon 21 Dec 2026 10:45 UTC+01:00" },
      { label: "Invitees", value: "anna@example.com, ben@example.com" },
      { label: "Agenda", value: "Scope, owners and dates." },
      { label: "Webex sends invitations", value: "yes" },
    ],
    arguments: { title: "Planning for the launch", start: "2026-12-21T09:00:00Z", end: "2026-12-21T09:45:00Z", invitees: ["anna@example.com", "ben@example.com"] },
  };
  waiting.set(id, request);
  emit({ kind: "approval", request });
}

export const mcpMock: McpApi = {
  mcpStatus: () => delay(status(), 60),
  mcpApply: async () => {
    if (state.settings.mcpEnabled && !token) token = newToken();
    const s = status();
    emit({ kind: "status", status: s });
    return delay(s, 200);
  },
  mcpToken: async () => { if (!token) token = newToken(); return delay(token, 60); },
  mcpRegenerateToken: async () => { token = newToken(); return delay(token, 150); },
  mcpTools: async (): Promise<McpToolInfo[]> =>
    delay(CATALOG.map((t) => ({ ...t, defaultMode: t.write ? "ask" : "allow", mode: mode(t.name, t.write) })), 60),
  mcpActivity: () => delay([...activity], 60),
  mcpClearActivity: async () => { activity.length = 0; return delay(undefined, 50); },
  mcpApprovalRespond: async (id, allow) => {
    const req = waiting.get(id);
    if (!req) return false;
    waiting.delete(id);
    emit({ kind: "approvalClosed", id });
    log(req.tool, req.arguments, allow ? "ok" : "denied", allow ? '{"id":"mt-demo"}' : "The user denied this action in rustyex.");
    return true;
  },
};
