<script lang="ts">
  import type { StatusGlyph } from "./util";
  let { glyph }: { glyph: StatusGlyph } = $props();
</script>

<svg viewBox="0 0 16 16" aria-hidden="true">
  {#if glyph === "clock"}
    <circle cx="8" cy="8" r="6.6" fill="var(--c)" /><path d="M8 4.3V8l2.6 1.6" fill="none" stroke="var(--bg-elev)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
  {:else if glyph === "moon"}
    <path d="M10.9 11.6A5.6 5.6 0 0 1 6.1 2.2a6.2 6.2 0 1 0 7.7 7.6 5.6 5.6 0 0 1-2.9 1.8z" fill="var(--c)" />
  {:else if glyph === "video"}
    <rect x="1.6" y="4.4" width="8.6" height="7.2" rx="1.6" fill="var(--c)" /><path d="M11 7.2l3.4-2v5.6L11 8.8z" fill="var(--c)" />
  {:else if glyph === "phone"}
    <path d="M4.7 1.9l1.7 2.9-1.3 1.3a8.6 8.6 0 0 0 4.8 4.8l1.3-1.3 2.9 1.7-.6 2.1c-.2.6-.8 1-1.5.9A12.3 12.3 0 0 1 1.7 4c-.1-.7.3-1.3.9-1.5z" fill="var(--c)" />
  {:else if glyph === "screen"}
    <rect x="1.5" y="2.6" width="13" height="8.6" rx="1.4" fill="var(--c)" /><path d="M5.5 13.6h5" stroke="var(--c)" stroke-width="1.6" stroke-linecap="round" />
  {:else if glyph === "plane"}
    <path d="M14.4 7.1c.7 0 .7 1.8 0 1.8H10L7 13.6H5.6L7.2 8.9H4.1L3 10.4H1.8l.7-2.4-.7-2.4H3l1.1 1.5h3.1L5.6 2.4H7l3 4.7z" fill="var(--c)" />
  {/if}
</svg>

<style>
  svg { width: 100%; height: 100%; display: block; }
</style>
