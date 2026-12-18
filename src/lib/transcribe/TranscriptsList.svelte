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
    return m >= 60 ? Math.floor(m / 60) + " h " + (m % 60) + " min" : m + " min";
  }

  const spaceName = (id: string | null) => (id ? app.rooms.find((r) => r.id === id)?.title ?? "the meeting space" : "");

  async function view(t: TranscriptInfo, line: number | null = null) {
    try {
      open = { info: t, text: await api.transcriptRead(t.name), line };
      if (line !== null) void tick().then(() => document.getElementById("tl-" + line)?.scrollIntoView({ block: "center" }));
    } catch (e) {
      notify("Could not open the transcript. " + errText(e));
    }
  }

  async function reveal(t: TranscriptInfo) {
    try {
      await api.transcriptReveal(t.name);
    } catch (e) {
      notify("Could not show the file. " + errText(e));
    }
  }

  function share(t: TranscriptInfo) {
    if (!t.roomId || busy[t.name]) return;
    askConfirm({
      title: "Share the transcript",
      body: "This sends the file " + t.name + " to " + spaceName(t.roomId) + ". Everyone in the space can read it.",
      label: "Share",
      run: async () => {
        busy[t.name] = true;
        try {
          await api.transcriptShare(t.name, t.roomId);
          notify("Shared the transcript to " + spaceName(t.roomId) + ".");
        } catch (e) {
          notify("Could not share the transcript. " + errText(e));
        } finally {
          busy[t.name] = false;
        }
      },
    });
  }
</script>

<div class="tr">
  <div class="bar">
    <p class="muted small">Transcripts are saved on this computer. Share sends one to its space only when you click.</p>
    <button class="btn" onclick={load} disabled={loading}>{loading ? "Loading..." : "Refresh"}</button>
  </div>

  {#if loading && rows.length === 0}
    <p class="muted center">Loading transcripts...</p>
  {:else if error}
    <p class="err center" role="alert">Could not load transcripts. {error}</p>
  {:else if rows.length === 0}
    <p class="muted center">No transcripts yet. Start one with the Transcribe button in a call.</p>
  {:else}
    <ul>
      {#each rows as t (t.name)}
        <li>
          <div class="info">
            <span class="title">{t.title || "Meeting"}</span>
            <span class="sub muted">
              {#if t.started}{formatDay(t.started)}, {formatTime(t.started)}{/if}
              {#if t.durationSeconds} · {duration(t.durationSeconds)}{/if}
              {#if t.lines} · {t.lines} {t.lines === 1 ? "line" : "lines"}{/if}
              · {formatBytes(t.sizeBytes)}
            </span>
          </div>
          <button class="btn" onclick={() => view(t)}><Icon name="file" size={15} /> Open</button>
          <button class="btn" onclick={() => void summarizeTranscript(t)} title={"Write a summary with decisions and action items on this " + DEVICE} disabled={!t.lines}><Icon name="sparkles" size={15} /> Summarize</button>
          <button class="btn ghost" onclick={() => void showSavedSummary(t)} title="Show the saved summary">Summary</button>
          <button class="btn ghost" onclick={() => reveal(t)} title="Show the file in its folder"><Icon name="folder" size={15} /> {revealLabel()}</button>
          <button class="btn ghost" onclick={() => share(t)} disabled={!t.roomId || busy[t.name]} title={t.roomId ? "Send the file to " + spaceName(t.roomId) : "No space is saved with this transcript"}>
            <Icon name="send" size={15} /> {busy[t.name] ? "Sharing..." : "Share in space"}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <p class="credit muted">Speech recognition uses NVIDIA Parakeet TDT 0.6B v3 in the ONNX export by istupakov. The model is licensed under CC-BY-4.0. It runs on this computer.</p>
</div>

{#if open}
  <Modal title={open.info.title || "Transcript"} width={640} onclose={() => (open = null)}>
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
