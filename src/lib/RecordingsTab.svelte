<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "./api";
  import { notify } from "./state.svelte";
  import type { RecordingView } from "./types";
  import { errText, formatBytes, formatDay, formatTime } from "./util";
  import { t as tr, type MessageKey } from "./i18n.svelte";
  import Icon from "./Icon.svelte";
  import WebexNotes from "./WebexNotes.svelte";

  const RANGES: { days: number; label: MessageKey }[] = [
    { days: 30, label: "views.rec.range30" },
    { days: 90, label: "views.rec.range90" },
    { days: 365, label: "views.rec.range365" },
  ];

  let days = $state(30);
  let rows = $state<RecordingView[]>([]);
  let loading = $state(true);
  let error = $state("");
  let busy = $state<Record<string, "play" | "download" | undefined>>({});
  // The range of the Webex transcripts. It follows the chips and the Refresh button.
  let notesRange = $state(rangeFor(30));
  let gen = 0;

  function rangeFor(d: number) {
    const to = new Date();
    return { from: new Date(to.getTime() - d * 86_400_000).toISOString(), to: to.toISOString() };
  }

  async function load() {
    notesRange = rangeFor(days);
    const mine = ++gen;
    loading = true;
    error = "";
    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    try {
      const list = await api.recordings(from.toISOString(), to.toISOString());
      if (mine === gen) rows = list;
    } catch (e) {
      if (mine === gen) {
        rows = [];
        error = errText(e);
      }
    } finally {
      if (mine === gen) loading = false;
    }
  }

  onMount(load);

  function duration(s: number | null): string {
    if (s == null) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return tr("views.rec.hoursMin", { h, m });
    return tr("views.rec.min", { m: Math.max(1, Math.round(s / 60)) });
  }

  async function run(r: RecordingView, kind: "play" | "download") {
    if (busy[r.id]) return;
    busy[r.id] = kind;
    try {
      if (kind === "play") await api.recordingPlay(r.id);
      else notify(tr("views.rec.saved", { path: await api.recordingDownload(r.id) }));
    } catch (e) {
      notify(tr(kind === "play" ? "views.rec.playError" : "views.rec.downloadError", { error: errText(e) }));
    } finally {
      busy[r.id] = undefined;
    }
  }
</script>

<div class="rec">
  <div class="bar">
    <div class="seg" role="group" aria-label={tr("views.rec.rangeLabel")}>
      {#each RANGES as r (r.days)}
        <button class="chip" class:on={days === r.days} aria-pressed={days === r.days} onclick={() => { days = r.days; load(); }}>{tr(r.label)}</button>
      {/each}
    </div>
    <button class="btn" onclick={load} disabled={loading}>{loading ? tr("common.loading") : tr("views.refresh")}</button>
  </div>

  {#if loading && rows.length === 0}
    <p class="muted center">{tr("views.rec.loading")}</p>
  {:else if error}
    <p class="err center" role="alert">{tr("views.rec.loadError", { error })}</p>
  {:else if rows.length === 0}
    <p class="muted center">{tr("views.rec.none", { range: tr(RANGES.find((r) => r.days === days)?.label ?? "views.rec.range30") })}</p>
  {:else}
    <ul>
      {#each rows as r (r.id)}
        <li>
          <div class="info">
            <span class="title">{r.title}</span>
            <span class="sub muted">
              {#if r.created}{formatDay(r.created)}, {formatTime(r.created)}{/if}
              {#if r.durationSeconds != null} · {duration(r.durationSeconds)}{/if}
              {#if r.sizeBytes != null} · {formatBytes(r.sizeBytes)}{/if}
              {#if r.format} · {r.format}{/if}
            </span>
          </div>
          <button class="btn" onclick={() => run(r, "play")} disabled={!r.hasPlayback || !!busy[r.id]} title={r.hasPlayback ? tr("views.rec.playTitle") : tr("views.rec.noPlayback")}>
            <Icon name="video" size={15} /> {busy[r.id] === "play" ? tr("views.rec.opening") : tr("views.rec.play")}
          </button>
          <button class="btn ghost" onclick={() => run(r, "download")} disabled={!!busy[r.id]} title={tr("views.rec.downloadTitle")} aria-label={tr("views.rec.downloadName", { title: r.title })}>
            <Icon name="download" size={15} /> {busy[r.id] === "download" ? tr("views.rec.saving") : tr("views.rec.download")}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <h2>{tr("views.rec.notesTitle")}</h2>
  <p class="muted small">{tr("views.rec.notesNote")}</p>
  <WebexNotes from={notesRange.from} to={notesRange.to} />
</div>

<style>
  h2 { margin: var(--s4) 0 0; font-size: 14px; font-weight: 650; }
  .small { margin: 0; font-size: 12px; }
  .rec { display: flex; flex-direction: column; gap: var(--s3); }
  .bar { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
  .seg { display: flex; gap: var(--s1); }
  .chip { padding: var(--s1) var(--s3); border: 1px solid var(--border); border-radius: 999px; background: transparent; color: var(--fg-muted); font: inherit; font-size: 12px; cursor: pointer; }
  .chip:hover { background: var(--bg-hover); }
  .chip.on { background: var(--accent-soft); border-color: var(--accent); color: var(--fg); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li:hover { border-color: var(--border-strong); background: var(--bg-side); }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
  .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .center { text-align: center; margin-top: var(--s6); }
  .err { color: var(--danger); }
</style>
