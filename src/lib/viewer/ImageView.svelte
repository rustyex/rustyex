<script lang="ts">
  import Icon from "../Icon.svelte";
  import { t } from "../i18n.svelte";

  let { src, name }: { src: string; name: string } = $props();

  const MIN = 1;
  const MAX = 8;
  let z = $state(1);
  let x = $state(0);
  let y = $state(0);
  let natural = $state({ w: 0, h: 0 });
  let stage: HTMLDivElement;
  let drag: { id: number; sx: number; sy: number; x: number; y: number } | null = null;
  let dragging = $state(false);

  $effect(() => { void src; z = 1; x = 0; y = 0; });

  /** Zooms to `next` and keeps the point under `px, py` in place. The point is relative to the stage center. */
  function zoomTo(next: number, px = 0, py = 0) {
    const nz = Math.min(MAX, Math.max(MIN, next));
    if (nz === MIN) { z = 1; x = 0; y = 0; return; }
    x = px - (nz * (px - x)) / z;
    y = py - (nz * (py - y)) / z;
    z = nz;
  }

  function center(e: { clientX: number; clientY: number }) {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2] as const;
  }

  function onwheel(e: WheelEvent) {
    e.preventDefault();
    const [px, py] = center(e);
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
    zoomTo(z * factor, px, py);
  }

  function ondblclick(e: MouseEvent) {
    const [px, py] = center(e);
    zoomTo(z > 1 ? 1 : 2.5, px, py);
  }

  function onpointerdown(e: PointerEvent) {
    if (z <= 1 || e.button !== 0) return;
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x, y };
    dragging = true;
    stage.setPointerCapture(e.pointerId);
  }
  function onpointermove(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    x = drag.x + e.clientX - drag.sx;
    y = drag.y + e.clientY - drag.sy;
  }
  function onpointerup(e: PointerEvent) {
    if (drag?.id === e.pointerId) { drag = null; dragging = false; }
  }

  /** Zoom commands from the toolbar and the keyboard. */
  export function zoom(cmd: "in" | "out" | "reset") {
    if (cmd === "reset") zoomTo(1);
    else zoomTo(cmd === "in" ? z * 1.25 : z / 1.25);
  }
</script>

<div
  class="stage"
  class:zoomed={z > 1}
  class:dragging
  bind:this={stage}
  {onwheel}
  {ondblclick}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  onpointercancel={onpointerup}
  role="presentation"
>
  <img
    {src}
    alt={name}
    draggable="false"
    onload={(e) => { const i = e.currentTarget as HTMLImageElement; natural = { w: i.naturalWidth, h: i.naturalHeight }; }}
    style:transform="translate({x}px, {y}px) scale({z})"
  />
</div>
<div class="glass tools" role="toolbar" aria-label={t("dialog.viewer.imageZoom")}>
  <button class="icon-btn sm" onclick={() => zoom("out")} disabled={z <= MIN} aria-label={t("dialog.viewer.zoomOut")} title={t("dialog.viewer.zoomOut")}><span class="glyph">&minus;</span></button>
  <button class="pct" onclick={() => zoom("reset")} title={t("dialog.viewer.fitWindow")}>{Math.round(z * 100)}%</button>
  <button class="icon-btn sm" onclick={() => zoom("in")} disabled={z >= MAX} aria-label={t("dialog.viewer.zoomIn")} title={t("dialog.viewer.zoomIn")}><Icon name="plus" size={14} /></button>
  {#if natural.w}<span class="dims">{natural.w} &times; {natural.h}</span>{/if}
</div>

<style>
  .stage { position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden; padding: var(--s6); touch-action: none; cursor: zoom-in; }
  .stage.zoomed { cursor: grab; }
  .stage.dragging { cursor: grabbing; }
  img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--radius-sm); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18); transform-origin: center; user-select: none; transition: transform 0.18s cubic-bezier(0.32, 0.72, 0, 1); will-change: transform; }
  .dragging img { transition: none; }
  .tools { position: absolute; left: 50%; bottom: var(--s4); transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--glass-border); border-radius: 999px; }
  .tools .icon-btn { border-radius: 999px; }
  .glyph { font-size: 18px; line-height: 1; }
  .pct { min-width: 52px; height: 28px; padding: 0 var(--s2); border-radius: 999px; font-size: 12px; font-variant-numeric: tabular-nums; text-align: center; color: var(--fg); }
  .pct:hover { background: var(--bg-hover); }
  .dims { padding: 0 var(--s3) 0 var(--s1); font-size: 12px; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
</style>
