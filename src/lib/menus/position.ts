// Places a menu inside the window. Menu.svelte uses it.

/** Space in px between a menu and the window edge. */
export const EDGE = 8;

/**
 * The top left corner of a menu. "left" opens to the right of the anchor. "right" opens to the left of it.
 * height is the measured height of the menu. Before the first measurement the caller passes an estimate.
 */
export function menuPosition(
  anchor: { x: number; y: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
  align: "left" | "right" = "left",
): { x: number; y: number } {
  const left = align === "right" ? anchor.x - size.width : anchor.x;
  return {
    x: Math.max(EDGE, Math.min(left, view.width - size.width - EDGE)),
    y: Math.max(EDGE, Math.min(anchor.y, view.height - size.height - EDGE)),
  };
}
