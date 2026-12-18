<script lang="ts">
  import { DEVICE, revealLabel } from "../platform";
  // Saved transcripts with Open, Reveal in Finder and Share in space. Share asks first and never runs on its own.
  import { onMount } from "svelte";
  import { api } from "../api";
  import { app, askConfirm, notify } from "../state.svelte";
  import type { TranscriptInfo } from "../types";
  import { errText, formatBytes, formatDay, formatTime } from "../util";
  import Icon from "../Icon.svelte";
  import Modal from "../Modal.svelte";
  import { t as tr, tn } from "../i18n.svelte";
  import { transcriptsUi } from "./callTranscribe.svelte";
  import { tick } from "svelte";
  import { parseTranscript } from "./transcriptText";
  import { showSavedSummary, summarizeTranscript } from "../state/llm.svelte";

  let rows = $state<TranscriptInfo[]>([]);
  let loading = $state(true);
  let error = $state("");
  let busy = $state<Record<string, boolean>>({});
  let open = $state<{ info: TranscriptInfo; text: string; line: number | null } | null>(null);
  const parsed = $derived(open ? parseTranscript(open.text) : null);

  async function load() {
    loading = true;
    error = "";
    try {
      rows = await api.transcripts();
    } catch (e) {
      rows = [];
      error = errText(e);
    } finally {
      loading = false;
    }
  }

  onMount(load);

  // "Open transcript" in the toast after a call asks for one file.
  $effect(() => {
    const name = transcriptsUi.openName;
    if (!name || loading) return;
    const line = transcriptsUi.openLine;
    transcriptsUi.openName = null;
    transcriptsUi.openLine = null;
    const t = rows.find((r) => r.name === name);
    if (t) void view(t, line);
    else void load().then(() => { const n = rows.find((r) => r.name === name); if (n) void view(n, line); });
  });

  function duration(s: number): string {
    if (!s) return "";
    const m = Math.max(1, Math.round(s / 60));
    return m >= 60 ? tr("calls.tl.durHM", { h: Math.floor(m / 60), m: m % 60 }) : tr("calls.tl.durM", { m });
  }

  const spaceName = (id: string | null) => (id ? app.rooms.find((r) => r.id === id)?.title ?? tr("calls.tl.spaceFallback") : "");

  async function view(t: TranscriptInfo, line: number | null = null) {
    try {
      open = { info: t, text: await api.transcriptRead(t.name), line };
      if (line !== null) void tick().then(() => document.getElementById("tl-" + line)?.scrollIntoView({ block: "center" }));
    } catch (e) {
      notify(tr("calls.tl.openFail", { error: errText(e) }));
    }
  }

  async function reveal(t: TranscriptInfo) {
    try {
      await api.transcriptReveal(t.name);
    } catch (e) {
      notify(tr("calls.tl.revealFail", { error: errText(e) }));
    }
  }

  function share(t: TranscriptInfo) {
    if (!t.roomId || busy[t.name]) return;
    askConfirm({
      title: tr("calls.tl.shareTitle"),
      body: tr("calls.tl.shareBody", { file: t.name, space: spaceName(t.roomId) }),
      label: tr("calls.tl.share"),
      run: async () => {
        busy[t.name] = true;
        try {
          await api.transcriptShare(t.name, t.roomId);
          notify(tr("calls.tl.shared", { space: spaceName(t.roomId) }));
        } catch (e) {
          notify(tr("calls.tl.shareFail", { error: errText(e) }));
        } finally {
          busy[t.name] = false;
        }
      },
    });
  }
</script>

<div class="tr">
  <div class="bar">
    <p class="muted small">{tr("calls.tl.intro")}</p>
    <button class="btn" onclick={load} disabled={loading}>{loading ? tr("common.loading") : tr("calls.tl.refresh")}</button>
  </div>

  {#if loading && rows.length === 0}
    <p class="muted center">{tr("calls.tl.loading")}</p>
  {:else if error}
    <p class="err center" role="alert">{tr("calls.tl.loadFail", { error })}</p>
  {:else if rows.length === 0}
    <p class="muted center">{tr("calls.tl.none")}</p>
  {:else}
    <ul>
      {#each rows as t (t.name)}
        <li>
          <div class="info">
            <span class="title">{t.title || tr("calls.tl.meeting")}</span>
            <span class="sub muted">
              {#if t.started}{formatDay(t.started)}, {formatTime(t.started)}{/if}
              {#if t.durationSeconds} · {duration(t.durationSeconds)}{/if}
              {#if t.lines} · {tn("calls.tl.lines", t.lines)}{/if}
              · {formatBytes(t.sizeBytes)}
            </span>
          </div>
          <button class="btn" onclick={() => view(t)}><Icon name="file" size={15} /> {tr("calls.tl.open")}</button>
          <button class="btn" onclick={() => void summarizeTranscript(t)} title={tr("calls.tl.summarizeHint", { device: DEVICE })} disabled={!t.lines}><Icon name="sparkles" size={15} /> {tr("calls.tl.summarize")}</button>
          <button class="btn ghost" onclick={() => void showSavedSummary(t)} title={tr("calls.tl.showSummary")}>{tr("calls.tl.summary")}</button>
          <button class="btn ghost" onclick={() => reveal(t)} title={tr("calls.tl.revealHint")}><Icon name="folder" size={15} /> {revealLabel()}</button>
          <button class="btn ghost" onclick={() => share(t)} disabled={!t.roomId || busy[t.name]} title={t.roomId ? tr("calls.tl.sendHint", { space: spaceName(t.roomId) }) : tr("calls.tl.noSpace")}>
            <Icon name="send" size={15} /> {busy[t.name] ? tr("calls.tl.sharing") : tr("calls.tl.shareInSpace")}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <p class="credit muted">{tr("calls.tl.credit")}</p>
</div>

{#if open}
  <Modal title={open.info.title || tr("calls.tp.title")} width={640} onclose={() => (open = null)}>
    {#if parsed && parsed.entries.length > 0}
      <p class="head muted">{parsed.head.join(" · ")}</p>
      <ol class="lines">
        {#each parsed.entries as e (e.index)}
          <li id="tl-{e.index}" class:hit={open.line === e.index}>
            <span class="t">{e.time}</span>
            <span class="who">{e.speaker}</span>
            <span class="text">{e.text}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <pre class="md">{open.text}</pre>
    {/if}
  </Modal>
{/if}

<style>
  .tr { display: flex; flex-direction: column; gap: var(--s3); }
  .bar { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
  .small { margin: 0; font-size: 12px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li:hover { border-color: var(--border-strong); background: var(--bg-side); }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
  .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .center { text-align: center; margin-top: var(--s6); }
  .err { color: var(--danger); }
  .credit { margin: var(--s4) 0 0; font-size: 12px; text-align: center; }
  .head { margin: 0 0 var(--s3); font-size: 12px; }
  .lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; font-size: 13px; line-height: 1.5; }
  .lines li { display: grid; grid-template-columns: auto auto 1fr; gap: var(--s2); padding: 2px var(--s2); border-radius: var(--radius); }
  .lines li.hit { background: var(--accent-soft); }
  .t { color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  .who { font-weight: 600; }
  .md { margin: 0; white-space: pre-wrap; word-break: break-word; font: inherit; font-size: 13px; line-height: 1.5; }
</style>
