<script lang="ts">
  import { app } from "./state.svelte";
  import { copyText } from "./state/clipboard.svelte";
  import { isTauri } from "./api";
  import { mockMcpDemoApproval } from "./mock/mcp";
  import {
    mcp, loadMcp, setMcpEnabled, setMcpPort, setToolMode, confirmRegenerateToken, clearMcpActivity, startMcpEvents,
  } from "./state/mcp.svelte";
  import {
    MODE_LABELS, OUTCOME_LABELS, argsPreview, claudeCodeCommand, claudeCodeConfig, claudeDesktopConfig, maskToken,
  } from "./mcpConfig";
  import type { McpToolMode } from "./types";
  import Icon from "./Icon.svelte";

  let showToken = $state(false);
  let portText = $state("");
  let open = $state<number | null>(null);

  $effect(() => {
    if (app.dialog === "settings") { startMcpEvents(); void loadMcp(); }
  });
  $effect(() => { portText = String(mcp.status?.port ?? app.settings.mcpPort ?? 47830); });

  const on = $derived(!!mcp.status?.enabled);
  const endpoint = $derived({ port: mcp.status?.port ?? 47830, token: mcp.token, exePath: mcp.status?.exePath ?? "" });
  const ready = $derived(on && !!mcp.token);
  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const MODES: McpToolMode[] = ["ask", "allow", "off"];
</script>

<div class="mcp">
  <label class="check">
    <input type="checkbox" checked={on} disabled={mcp.busy} onchange={(e) => void setMcpEnabled(e.currentTarget.checked)} />
    <span>
      MCP server for AI agents
      <small class="muted">Lets an AI agent work with your Webex account through rustyex. It listens on 127.0.0.1 only and needs the token below. It is off until you turn it on.</small>
    </span>
  </label>

  {#if mcp.status?.error}
    <p class="status bad" role="alert">The server did not start. {mcp.status.error}</p>
  {:else if on && mcp.status?.running}
    <p class="status ok" role="status">Running at {mcp.status.url}</p>
  {:else if on}
    <p class="status" role="status">Starting...</p>
  {/if}

  <div class="row">
    <label for="mcp-port">Port</label>
    <span class="port">
      <input id="mcp-port" inputmode="numeric" maxlength="5" bind:value={portText} onchange={async () => { if (!(await setMcpPort(portText))) portText = String(mcp.status?.port ?? 47830); }} />
    </span>
  </div>

  {#if on}
    <div class="row stack">
      <span class="lab">Token</span>
      <div class="token">
        <code class="mono">{ready ? (showToken ? mcp.token : maskToken(mcp.token)) : "..."}</code>
        <button class="icon-btn sm" onclick={() => (showToken = !showToken)} aria-label={showToken ? "Hide token" : "Show token"} title={showToken ? "Hide" : "Show"} disabled={!ready}><Icon name={showToken ? "eye-off" : "eye"} size={14} /></button>
        <button class="icon-btn sm" onclick={() => copyText(mcp.token)} aria-label="Copy token" title="Copy" disabled={!ready}><Icon name="copy" size={14} /></button>
        <button class="btn" onclick={confirmRegenerateToken} disabled={!ready}>Make a new token</button>
      </div>
      <small class="muted">The token is stored like your Webex login, in the keychain of a release build. Anyone with the token can use the tools that are not off.</small>
    </div>

    {#if ready}
      <div class="snippets">
        <h4>Claude Desktop</h4>
        <small class="muted">Open Settings, Developer, Edit Config in Claude Desktop. Put this in claude_desktop_config.json and restart Claude Desktop. Claude Desktop starts rustyex as a command. rustyex must be running.</small>
        <div class="code"><pre>{claudeDesktopConfig(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeDesktopConfig(endpoint))} aria-label="Copy the Claude Desktop config" title="Copy"><Icon name="copy" size={14} /></button></div>
        <h4>Claude Code</h4>
        <small class="muted">Put this in .mcp.json of a project, or run the command.</small>
        <div class="code"><pre>{claudeCodeConfig(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeCodeConfig(endpoint))} aria-label="Copy the Claude Code config" title="Copy"><Icon name="copy" size={14} /></button></div>
        <div class="code"><pre>{claudeCodeCommand(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeCodeCommand(endpoint))} aria-label="Copy the Claude Code command" title="Copy"><Icon name="copy" size={14} /></button></div>
      </div>
    {/if}
  {/if}

  <div class="tools">
    <h4>Tools</h4>
    <small class="muted">Ask every time shows a dialog with the exact action. Tools that change Webex ask by default.</small>
    <ul>
      {#each mcp.tools as t (t.name)}
        <li>
          <span class="tname"><code>{t.name}</code>{#if t.write}<span class="badge">Changes Webex</span>{/if}<small class="muted">{t.description}</small></span>
          <select aria-label="Mode of {t.name}" value={t.mode} onchange={(e) => void setToolMode(t.name, e.currentTarget.value as McpToolMode)}>
            {#each MODES as m (m)}<option value={m}>{MODE_LABELS[m]}</option>{/each}
          </select>
        </li>
      {/each}
    </ul>
  </div>

  <div class="log">
    <div class="loghead">
      <h4>Activity</h4>
      <span class="logacts">
        {#if !isTauri}<button class="btn" onclick={mockMcpDemoApproval}>Preview the approval dialog</button>{/if}
        <button class="btn" onclick={clearMcpActivity} disabled={mcp.activity.length === 0}>Clear</button>
      </span>
    </div>
    {#if mcp.activity.length === 0}
      <small class="muted">No agent has called a tool yet. The log stays in memory and ends when you quit rustyex.</small>
    {:else}
      <ul class="entries">
        {#each mcp.activity as a (a.id)}
          <li class={a.outcome}>
            <button class="entry" aria-expanded={open === a.id} onclick={() => (open = open === a.id ? null : a.id)}>
              <span class="when">{time(a.time)}</span>
              <code>{a.tool}</code>
              <span class="out">{OUTCOME_LABELS[a.outcome]}</span>
              <span class="args">{argsPreview(a.arguments, 90)}</span>
            </button>
            {#if open === a.id}
              <pre class="detail">Arguments
{JSON.stringify(a.arguments, null, 2)}

Result
{a.result}</pre>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .mcp { display: flex; flex-direction: column; gap: var(--s3); }
  h4 { margin: var(--s2) 0 0; font-size: 13px; }
  small { display: block; font-size: 12px; }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .status { margin: 0; font-size: 12.5px; color: var(--fg-muted); }
  .status.ok { color: var(--ok); }
  .status.bad { color: var(--danger); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); }
  .row label, .lab { font-weight: 500; }
  .row.stack { flex-direction: column; align-items: stretch; gap: var(--s2); }
  .port input { width: 100px; text-align: right; font-variant-numeric: tabular-nums; }
  .token { display: flex; align-items: center; gap: var(--s2); }
  .token code { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .mono, code, pre { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; }
  .snippets { display: flex; flex-direction: column; gap: var(--s2); }
  .code { display: flex; align-items: flex-start; gap: var(--s2); border: 1px solid var(--border); border-radius: var(--radius); padding: var(--s2); }
  .code pre { flex: 1; margin: 0; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
  .tools ul, .entries { list-style: none; margin: var(--s2) 0 0; padding: 0; display: flex; flex-direction: column; }
  .tools li { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); padding: var(--s2) 0; border-bottom: 1px solid var(--border); }
  .tools li:last-child { border-bottom: 0; }
  .tname { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .badge { margin-left: var(--s2); font-size: 11px; font-weight: 600; color: var(--accent); }
  .tools select { flex: none; width: 150px; }
  .loghead { display: flex; align-items: center; justify-content: space-between; }
  .logacts { display: flex; gap: var(--s2); }
  .entries li { border-bottom: 1px solid var(--border); }
  .entry { display: grid; grid-template-columns: 70px 140px 60px minmax(0, 1fr); gap: var(--s2); align-items: baseline; width: 100%; text-align: left; padding: var(--s1) 0; font-size: 12px; }
  .when { color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  .args { color: var(--fg-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ui-monospace, "SF Mono", Menlo, monospace; }
  .out { font-weight: 600; }
  li.denied .out, li.error .out { color: var(--danger); }
  li.ok .out { color: var(--ok); }
  .detail { margin: 0 0 var(--s2); padding: var(--s2); max-height: 200px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--border); border-radius: var(--radius); user-select: text; }
</style>
