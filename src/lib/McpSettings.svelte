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
  import { formatDateWith, t as tr, tOr } from "./i18n.svelte";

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
  const time = (iso: string) => formatDateWith(iso, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const MODES: McpToolMode[] = ["ask", "allow", "off"];
</script>

<div class="mcp">
  <label class="check">
    <input type="checkbox" checked={on} disabled={mcp.busy} onchange={(e) => void setMcpEnabled(e.currentTarget.checked)} />
    <span>
      {tr("cfg.mcp.server")}
      <small class="muted">{tr("cfg.mcp.serverNote")}</small>
    </span>
  </label>

  {#if mcp.status?.error}
    <p class="status bad" role="alert">{tr("cfg.mcp.failed", { error: mcp.status.error })}</p>
  {:else if on && mcp.status?.running}
    <p class="status ok" role="status">{tr("cfg.mcp.running", { url: mcp.status.url ?? "" })}</p>
  {:else if on}
    <p class="status" role="status">{tr("cfg.mcp.starting")}</p>
  {/if}

  <div class="row">
    <label for="mcp-port">{tr("cfg.mcp.port")}</label>
    <span class="port">
      <input id="mcp-port" inputmode="numeric" maxlength="5" bind:value={portText} onchange={async () => { if (!(await setMcpPort(portText))) portText = String(mcp.status?.port ?? 47830); }} />
    </span>
  </div>

  {#if on}
    <div class="row stack">
      <span class="lab">{tr("cfg.mcp.token")}</span>
      <div class="token">
        <code class="mono">{ready ? (showToken ? mcp.token : maskToken(mcp.token)) : "..."}</code>
        <button class="icon-btn sm" onclick={() => (showToken = !showToken)} aria-label={showToken ? tr("cfg.mcp.hideToken") : tr("cfg.mcp.showToken")} title={showToken ? tr("cfg.mcp.hide") : tr("cfg.mcp.show")} disabled={!ready}><Icon name={showToken ? "eye-off" : "eye"} size={14} /></button>
        <button class="icon-btn sm" onclick={() => copyText(mcp.token)} aria-label={tr("cfg.mcp.copyToken")} title={tr("cfg.mcp.copy")} disabled={!ready}><Icon name="copy" size={14} /></button>
        <button class="btn" onclick={confirmRegenerateToken} disabled={!ready}>{tr("cfg.mcp.newToken")}</button>
      </div>
      <small class="muted">{tr("cfg.mcp.tokenNote")}</small>
    </div>

    {#if ready}
      <div class="snippets">
        <h3>Claude Desktop</h3>
        <small class="muted">{tr("cfg.mcp.desktopNote")}</small>
        <div class="code"><pre>{claudeDesktopConfig(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeDesktopConfig(endpoint))} aria-label={tr("cfg.mcp.copyDesktop")} title={tr("cfg.mcp.copy")}><Icon name="copy" size={14} /></button></div>
        <h3>Claude Code</h3>
        <small class="muted">{tr("cfg.mcp.codeNote")}</small>
        <div class="code"><pre>{claudeCodeConfig(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeCodeConfig(endpoint))} aria-label={tr("cfg.mcp.copyCodeConfig")} title={tr("cfg.mcp.copy")}><Icon name="copy" size={14} /></button></div>
        <div class="code"><pre>{claudeCodeCommand(endpoint)}</pre><button class="icon-btn sm" onclick={() => copyText(claudeCodeCommand(endpoint))} aria-label={tr("cfg.mcp.copyCodeCommand")} title={tr("cfg.mcp.copy")}><Icon name="copy" size={14} /></button></div>
      </div>
    {/if}
  {/if}

  <div class="tools">
    <h3>{tr("cfg.mcp.tools")}</h3>
    <small class="muted">{tr("cfg.mcp.toolsNote")}</small>
    <ul>
      {#each mcp.tools as t (t.name)}
        <li>
          <span class="tname"><code>{t.name}</code>{#if t.write}<span class="badge">{tr("cfg.mcp.writes")}</span>{/if}<small class="muted">{t.description}</small></span>
          <select aria-label={tr("cfg.mcp.modeOf", { name: t.name })} value={t.mode} onchange={(e) => void setToolMode(t.name, e.currentTarget.value as McpToolMode)}>
            {#each MODES as m (m)}<option value={m}>{tOr("cfg.mcp.mode." + m, MODE_LABELS[m])}</option>{/each}
          </select>
        </li>
      {/each}
    </ul>
  </div>

  <div class="log">
    <div class="loghead">
      <h3>{tr("cfg.mcp.activity")}</h3>
      <span class="logacts">
        {#if !isTauri}<button class="btn" onclick={mockMcpDemoApproval}>{tr("cfg.mcp.preview")}</button>{/if}
        <button class="btn" onclick={clearMcpActivity} disabled={mcp.activity.length === 0}>{tr("cfg.mcp.clear")}</button>
      </span>
    </div>
    {#if mcp.activity.length === 0}
      <small class="muted">{tr("cfg.mcp.noActivity")}</small>
    {:else}
      <ul class="entries">
        {#each mcp.activity as a (a.id)}
          <li class={a.outcome}>
            <button class="entry" aria-expanded={open === a.id} onclick={() => (open = open === a.id ? null : a.id)}>
              <span class="when">{time(a.time)}</span>
              <code>{a.tool}</code>
              <span class="out">{tOr("cfg.mcp.outcome." + a.outcome, OUTCOME_LABELS[a.outcome])}</span>
              <span class="args">{argsPreview(a.arguments, 90)}</span>
            </button>
            {#if open === a.id}
              <pre class="detail">{tr("cfg.mcp.arguments")}{"\n"}{JSON.stringify(a.arguments, null, 2)}{"\n\n"}{tr("cfg.mcp.result")}{"\n"}{a.result}</pre>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .mcp { display: flex; flex-direction: column; gap: var(--s3); }
  h3 { margin: var(--s2) 0 0; font-size: 13px; }
  small { display: block; font-size: 12px; }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .status { margin: 0; font-size: 12px; color: var(--fg-muted); }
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
