<script lang="ts">
  // Live transcript of the running session. The list follows new lines unless the user scrolled up.
  import { tick } from "svelte";
  import type { TranscriptLine } from "../types";
  import type { TranscribeStatus } from "./session.svelte";
  import { t } from "../i18n.svelte";

  interface Props { lines: TranscriptLine[]; status: TranscribeStatus; error?: string; onstop?: () => void }
  let { lines, status, error = "", onstop }: Props = $props();

  let list = $state<HTMLElement>();
  let follow = true;

  function clock(secs: number): string {
    const s = Math.max(0, Math.floor(secs));
    const two = (n: number) => String(n).padStart(2, "0");
    const h = Math.floor(s / 3600);
    return (h > 0 ? h + ":" : "") + two(Math.floor((s % 3600) / 60)) + ":" + two(s % 60);
  }

  function onscroll() {
    if (!list) return;
    follow = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  }

  $effect(() => {
    void lines.length;
    if (follow && list) void tick().then(() => list && (list.scrollTop = list.scrollHeight));
  });
</script>

<section class="panel" aria-label={t("calls.tp.title")}>
  <header>
    <h2>{t("calls.tp.title")}</h2>
    {#if status === "running"}
      <span class="badge live"><span class="dot" aria-hidden="true"></span>{t("calls.tx.running")}</span>
    {:else if status === "loading"}
      <span class="badge">{t("calls.tp.loadingModel")}</span>
    {:else if status === "stopping"}
      <span class="badge">{t("calls.tp.saving")}</span>
    {/if}
    {#if onstop && (status === "running" || status === "loading")}
      <button class="btn small" onclick={onstop}>{t("calls.tp.stop")}</button>
    {/if}
  </header>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  <ol bind:this={list} {onscroll} aria-live="polite">
    {#each lines as l, i (i)}
      <li>
        <span class="t">{clock(l.start)}</span>
        <span class="who" class:me={l.source === "me"}>{l.speaker}</span>
        <span class="text">{l.text}</span>
      </li>
    {:else}
      <li class="empty">{status === "running" ? t("calls.tp.waiting") : t("calls.tp.empty")}</li>
    {/each}
  </ol>
  <p class="note">{t("calls.tp.note")}</p>
</section>

<style>
  .panel { display: flex; flex-direction: column; min-height: 0; height: 100%; background: var(--bg-elev); border-left: 1px solid var(--border); }
  header { display: flex; align-items: center; gap: var(--s2); padding: var(--s3) var(--s4); border-bottom: 1px solid var(--border); }
  h2 { margin: 0 auto 0 0; font-size: 14px; font-weight: 650; }
  .badge { display: inline-flex; align-items: center; gap: 6px; padding: 2px var(--s2); border-radius: 999px; font-size: 12px; color: var(--fg-muted); background: var(--bg-hover); }
  .badge.live { color: var(--danger); background: color-mix(in srgb, var(--danger) 12%, transparent); font-weight: 600; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
  ol { flex: 1; min-height: 0; overflow-y: auto; list-style: none; margin: 0; padding: var(--s3) var(--s4); display: flex; flex-direction: column; gap: var(--s2); }
  li { display: grid; grid-template-columns: auto 1fr; column-gap: var(--s2); line-height: 1.4; }
  .t { color: var(--fg-muted); font-size: 12px; font-variant-numeric: tabular-nums; padding-top: 1px; }
  .who { font-weight: 600; font-size: 13px; }
  .who.me { color: var(--accent); }
  .text { grid-column: 2; }
  .empty { display: block; color: var(--fg-muted); text-align: center; margin-top: var(--s4); }
  .err { margin: var(--s2) var(--s4) 0; color: var(--danger); font-size: 12px; }
  .note { margin: 0; padding: var(--s2) var(--s4); font-size: 12px; color: var(--fg-muted); border-top: 1px solid var(--border); }
</style>
