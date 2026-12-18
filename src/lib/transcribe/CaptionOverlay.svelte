<script lang="ts">
  // Live captions over the call video. They show the last two transcript lines with the speaker name.
  // The captions fade out after a few seconds without new speech.
  import type { TranscriptLine } from "../types";
  import { lastCaptions } from "./captions";
  import { t } from "../i18n.svelte";

  interface Props { lines: TranscriptLine[]; hideAfterMs?: number }
  let { lines, hideAfterMs = 8000 }: Props = $props();

  let visible = $state(false);
  const captions = $derived(lastCaptions(lines));

  // The key changes when a new line comes or the last line grows, so each change shows the captions again.
  const stamp = $derived(captions.map((c) => c.key + ":" + c.text.length).join("|"));

  $effect(() => {
    void stamp;
    if (lines.length === 0) { visible = false; return; }
    visible = true;
    const t = setTimeout(() => (visible = false), hideAfterMs);
    return () => clearTimeout(t);
  });
</script>

{#if visible && captions.length > 0}
  <div class="caps" role="log" aria-live="polite" aria-label={t("calls.captions")}>
    {#each captions as c (c.key)}
      <p><span class="who">{c.speaker}</span> {c.text}</p>
    {/each}
  </div>
{/if}

<style>
  .caps { position: absolute; left: 50%; bottom: var(--s5); transform: translateX(-50%); width: min(720px, calc(100% - 2 * var(--s6))); display: flex; flex-direction: column; gap: 2px; padding: var(--s2) var(--s4); border-radius: var(--radius-lg); background: rgb(0 0 0 / 0.72); color: #fff; font-size: 16px; line-height: 1.4; text-align: center; pointer-events: none; z-index: 5; }
  p { margin: 0; overflow-wrap: anywhere; }
  .who { font-weight: 650; color: rgb(255 255 255 / 0.7); margin-right: var(--s1); }
</style>
