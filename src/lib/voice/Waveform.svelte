<script lang="ts">
  // Bars for a waveform. progress from 0 to 1 colors the played part.
  let { peaks, progress = 0, height = 28, live = false }: { peaks: number[]; progress?: number; height?: number; live?: boolean } = $props();
</script>

<span class="wave" class:live style:height="{height}px" aria-hidden="true">
  {#each peaks as p, i (i)}
    <span class="bar" class:played={(i + 0.5) / peaks.length <= progress} style:height="{Math.max(8, Math.round(p * 100))}%"></span>
  {/each}
</span>

<style>
  .wave { display: inline-flex; align-items: center; gap: 2px; min-width: 0; }
  .bar { flex: 1 1 0; min-width: 2px; max-width: 5px; border-radius: 2px; background: var(--fg-muted); opacity: 0.55; }
  .bar.played { background: var(--accent); opacity: 1; }
  .live .bar { background: var(--danger); opacity: 0.9; }
</style>
