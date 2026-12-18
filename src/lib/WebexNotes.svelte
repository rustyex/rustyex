<script lang="ts">
  // Transcripts and AI summaries that Webex made for past meetings.
  // Both need an optional OAuth scope. A missing scope shows a short hint and no error.
  import { api } from "./api";
  import { t as tr } from "./i18n.svelte";
  import { notify } from "./state.svelte";
  import type { WebexSummaryResult, WebexTranscriptView } from "./types";
  import { errText, formatDay, formatTime } from "./util";
  import { newestFirst } from "./webexNotes";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";

  interface Props {
    /** ISO times of the range. */
    from: string;
    to: string;
    /** Keeps only the rows that this returns. */
    filter?: (t: WebexTranscriptView) => boolean;
    emptyText?: string;
  }
  let { from, to, filter, emptyText }: Props = $props();

  let rows = $state<WebexTranscriptView[]>([]);
  let hint = $state("");
  let loading = $state(true);
  let error = $state("");
  let busy = $state<Record<string, "text" | "summary" | undefined>>({});
  let text = $state<{ title: string; body: string } | null>(null);
  let summary = $state<{ title: string; result: WebexSummaryResult } | null>(null);
  let gen = 0;

  async function load(f: string, t: string) {
    const mine = ++gen;
    loading = true;
    error = "";
    try {
      const list = await api.webexTranscripts(f, t);
      if (mine !== gen) return;
      hint = list.hint ?? "";
      rows = newestFirst(filter ? list.items.filter(filter) : list.items);
    } catch (e) {
      if (mine !== gen) return;
      rows = [];
      hint = "";
      error = errText(e);
    } finally {
      if (mine === gen) loading = false;
    }
  }

  $effect(() => {
    void load(from, to);
  });

  function duration(s: number | null): string {
    if (!s) return "";
    const m = Math.max(1, Math.round(s / 60));
    return m >= 60 ? tr("misc.notes.durHours", { h: Math.floor(m / 60), m: m % 60 }) : tr("misc.notes.durMinutes", { m });
  }

  async function showText(t: WebexTranscriptView) {
    if (busy[t.id]) return;
    busy[t.id] = "text";
    try {
      text = { title: t.title, body: await api.webexTranscriptRead(t.id) };
    } catch (e) {
      notify(tr("misc.notes.openFailed", { error: errText(e) }));
    } finally {
      busy[t.id] = undefined;
    }
  }

  async function showSummary(t: WebexTranscriptView) {
    if (busy[t.id]) return;
    if (!t.meetingId) { notify(tr("misc.notes.noMeetingId")); return; }
    busy[t.id] = "summary";
    try {
      summary = { title: t.title, result: await api.webexSummary(t.meetingId) };
    } catch (e) {
      notify(tr("misc.notes.summaryFailed", { error: errText(e) }));
    } finally {
      busy[t.id] = undefined;
    }
  }
</script>

<div class="notes">
  {#if loading && rows.length === 0}
    <p class="muted center">{tr("misc.notes.loading")}</p>
  {:else if error}
    <p class="err center" role="alert">{tr("misc.notes.loadFailed", { error })}</p>
  {:else if hint}
    <p class="muted center hint" role="status">{hint}</p>
  {:else if rows.length === 0}
    <p class="muted center">{emptyText ?? tr("misc.notes.empty")}</p>
  {:else}
    <ul>
      {#each rows as t (t.id)}
        <li>
          <div class="info">
            <span class="title">{t.title}</span>
            <span class="sub muted">
              {#if t.started}{formatDay(t.started)}, {formatTime(t.started)}{/if}
              {#if t.durationSeconds} · {duration(t.durationSeconds)}{/if}
            </span>
          </div>
          <button class="btn" onclick={() => showText(t)} disabled={!!busy[t.id]}><Icon name="file" size={15} /> {busy[t.id] === "text" ? tr("misc.notes.opening") : tr("misc.notes.transcript")}</button>
          <button class="btn ghost" onclick={() => showSummary(t)} disabled={!!busy[t.id] || !t.meetingId} title={t.meetingId ? tr("misc.notes.summaryTip") : tr("misc.notes.noMeetingIdTip")}><Icon name="quote" size={15} /> {busy[t.id] === "summary" ? tr("misc.notes.opening") : tr("misc.notes.summary")}</button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

{#if text}
  <Modal title={text.title} width={640} onclose={() => (text = null)}>
    <pre class="md">{text.body}</pre>
  </Modal>
{/if}

{#if summary}
  <Modal title={tr("misc.notes.summaryOf", { title: summary.title })} width={560} onclose={() => (summary = null)}>
    {#if summary.result.hint}
      <p class="muted" role="status">{summary.result.hint}</p>
    {:else if !summary.result.summary || (!summary.result.summary.text && summary.result.summary.actionItems.length === 0)}
      <p class="muted">{tr("misc.notes.noSummary")}</p>
    {:else}
      {#if summary.result.summary.text}<p class="sum">{summary.result.summary.text}</p>{/if}
      {#if summary.result.summary.actionItems.length > 0}
        <h3>{tr("misc.notes.actionItems")}</h3>
        <ul class="items">
          {#each summary.result.summary.actionItems as a, i (i)}<li>{a}</li>{/each}
        </ul>
      {/if}
      <p class="note muted">{tr("misc.notes.aiNote")}</p>
    {/if}
  </Modal>
{/if}

<style>
  .notes { display: flex; flex-direction: column; gap: var(--s3); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  .notes > ul > li { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  .notes > ul > li:hover { border-color: var(--border-strong); background: var(--bg-side); }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
  .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .center { text-align: center; margin: var(--s4) 0; }
  .hint { font-size: 13px; }
  .err { color: var(--danger); }
  .md { margin: 0; white-space: pre-wrap; word-break: break-word; font: inherit; font-size: 13px; line-height: 1.5; }
  .sum { margin: 0 0 var(--s3); line-height: 1.5; white-space: pre-wrap; }
  h3 { margin: var(--s3) 0 var(--s1); font-size: 13px; font-weight: 650; }
  .items { list-style: disc; padding-left: var(--s5); gap: var(--s1); }
  .note { margin: var(--s3) 0 0; font-size: 12px; }
</style>
