<script lang="ts">
  let { onresize, label, value, min, max }: { onresize: (delta: number) => void; label: string; value: number; min: number; max: number } = $props();
  let dragging = $state(false);
  let lastX = 0;

  function down(e: PointerEvent) {
    dragging = true;
    lastX = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    onresize(e.clientX - lastX);
    lastX = e.clientX;
  }
  function key(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") { onresize(-16); e.preventDefault(); }
    if (e.key === "ArrowRight") { onresize(16); e.preventDefault(); }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="resizer"
  class:dragging
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={Math.round(value)}
  aria-valuemin={min}
  aria-valuemax={max}
  tabindex="0"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={() => (dragging = false)}
  onpointercancel={() => (dragging = false)}
  onkeydown={key}
></div>

<style>
  .resizer { width: 5px; margin: 0 -2px; cursor: col-resize; position: relative; z-index: 2; touch-action: none; }
  .resizer::after { content: ""; position: absolute; left: 2px; top: 0; bottom: 0; width: 1px; background: var(--border); }
  .resizer:hover::after, .resizer.dragging::after { background: var(--accent); width: 2px; left: 1.5px; }
</style>
