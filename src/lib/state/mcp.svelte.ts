// State of the MCP server. The settings tab Integrations and the approval dialog use it.
import { api, onMcpEvent } from "../api";
import { addActivity, parsePort, toolMode } from "../mcpConfig";
import type { McpActivityEntry, McpApprovalRequest, McpEvent, McpStatus, McpToolInfo, McpToolMode } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { updateSettings } from "./settings.svelte";

export const mcp = $state<{
  status: McpStatus | null;
  token: string;
  tools: McpToolInfo[];
  activity: McpActivityEntry[];
  /** Calls that wait for the user. The dialog shows the first. */
  pending: McpApprovalRequest[];
  busy: boolean;
}>({ status: null, token: "", tools: [], activity: [], pending: [], busy: false });

function onEvent(e: McpEvent) {
  if (e.kind === "approval") {
    if (!mcp.pending.some((p) => p.id === e.request.id)) mcp.pending = [...mcp.pending, e.request];
  } else if (e.kind === "approvalClosed") {
    mcp.pending = mcp.pending.filter((p) => p.id !== e.id);
  } else if (e.kind === "activity") {
    mcp.activity = addActivity(mcp.activity, e.entry);
  } else if (e.kind === "status") {
    mcp.status = e.status;
  }
}

let listening: Promise<unknown> | null = null;
/** Listens for approval requests, log entries and status changes. Safe to call many times. */
export function startMcpEvents() {
  listening ??= onMcpEvent(onEvent);
}

/** Loads the status, the tools and the log. Loads the token only when the server is on. */
export async function loadMcp() {
  try {
    const [status, tools, activity] = await Promise.all([api.mcpStatus(), api.mcpTools(), api.mcpActivity()]);
    mcp.status = status;
    mcp.tools = tools;
    mcp.activity = activity;
    if (status.enabled) mcp.token = await api.mcpToken();
  } catch (e) {
    notify(errText(e));
  }
}

export async function setMcpEnabled(on: boolean) {
  mcp.busy = true;
  try {
    await updateSettings({ mcpEnabled: on });
    mcp.status = await api.mcpApply();
    if (on) mcp.token = await api.mcpToken();
  } catch (e) {
    notify(errText(e));
  } finally {
    mcp.busy = false;
  }
}

/** Saves a new port and restarts the server. Returns false when the text is no port. */
export async function setMcpPort(text: string): Promise<boolean> {
  const port = parsePort(text);
  if (port === null) {
    notify("The port must be a number from 1024 to 65535.");
    return false;
  }
  mcp.busy = true;
  try {
    await updateSettings({ mcpPort: port });
    mcp.status = await api.mcpApply();
  } catch (e) {
    notify(errText(e));
  } finally {
    mcp.busy = false;
  }
  return true;
}

export async function setToolMode(tool: string, mode: McpToolMode) {
  const next = { ...(app.settings.mcpTools ?? {}), [tool]: mode };
  await updateSettings({ mcpTools: next });
  mcp.tools = mcp.tools.map((t) => (t.name === tool ? { ...t, mode: toolMode(next, t.name, t.write) } : t));
}

/** Asks first. A new token ends all agent connections that use the old one. */
export function confirmRegenerateToken() {
  app.confirm = {
    title: "Make a new token",
    body: "The old token stops working at once. Agents that use it cannot connect until you put the new token in their config.",
    label: "Make a new token",
    danger: true,
    run: async () => {
      try { mcp.token = await api.mcpRegenerateToken(); notify("New token made."); }
      catch (e) { notify(errText(e)); }
    },
  };
}

export async function clearMcpActivity() {
  try { await api.mcpClearActivity(); mcp.activity = []; } catch (e) { notify(errText(e)); }
}

/** The answer of the user. The call goes on or fails with a denial. */
export async function answerApproval(id: string, allow: boolean) {
  mcp.pending = mcp.pending.filter((p) => p.id !== id);
  try { await api.mcpApprovalRespond(id, allow); } catch (e) { notify(errText(e)); }
}
