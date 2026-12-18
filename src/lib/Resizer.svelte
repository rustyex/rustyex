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
  /* The grid gives the handle a column of 0 px. The handle has no line. A soft bar shows on hover and while dragging. */
  .resizer { width: 8px; margin: 0 -4px; cursor: col-resize; position: relative; z-index: 2; touch-action: none; }
  /* The hit area is 24 px wide. It reaches 2 px into the list and 10 px into the content, so it leaves most of the list scrollbar and the message avatars free. */
  .resizer::before { content: ""; position: absolute; top: 0; bottom: 0; left: -2px; right: -14px; }
  .resizer::after { content: ""; position: absolute; left: 3px; top: 0; bottom: 0; width: 2px; border-radius: 1px; background: var(--accent); opacity: 0; transition: opacity 0.15s; }
  .resizer:hover::after, .resizer.dragging::after, .resizer:focus-visible::after { opacity: 0.45; }
</style>
