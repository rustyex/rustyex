// Drag an attachment out of the message list into Finder or another app.
// The pure helpers are here. The Tauri call is in state/dragOut.svelte.ts.

/** Files over this size do not prefetch on hover. The user can still download them. */
export const DRAG_MAX_BYTES = 200 * 1024 * 1024;

/** The pointer must move this far while the button is down before a drag starts. */
export const DRAG_THRESHOLD_PX = 5;

export function canPrefetch(size: number | null | undefined): boolean {
  return size == null || (size >= 0 && size <= DRAG_MAX_BYTES);
}

/** True when the pointer moved far enough from the press point to start a drag. */
export function movedEnough(from: { x: number; y: number }, to: { x: number; y: number }, threshold = DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= threshold;
}

/** A short label for the drag image. Long names keep the start and the extension. */
export function dragLabel(name: string, max = 28): string {
  const n = name.trim() || "file";
  if (n.length <= max) return n;
  const dot = n.lastIndexOf(".");
  const ext = dot > 0 && n.length - dot <= 6 ? n.slice(dot) : "";
  return n.slice(0, Math.max(1, max - ext.length - 1)) + "…" + ext;
}
