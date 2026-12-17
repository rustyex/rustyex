// Pure logic of the split view. The state lives in state/split.svelte.ts.

export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.5;

/** Keeps the width share of the first pane in range. Bad values give the default. */
export function clampRatio(r: unknown): number {
  if (typeof r !== "number" || !Number.isFinite(r)) return SPLIT_DEFAULT;
  return Math.round(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r)) * 1000) / 1000;
}

/** Moves the divider by delta pixels in a container of the given width. */
export function dragRatio(ratio: number, delta: number, total: number): number {
  if (!(total > 0)) return clampRatio(ratio);
  return clampRatio(ratio + delta / total);
}

interface RoomLike { id: string; hidden?: boolean }

/** Checks a saved space id. Returns null when the space is gone or is the first pane. */
export function validSplitRoom(saved: string | null | undefined, rooms: RoomLike[], primaryId: string | null): string | null {
  if (!saved || saved === primaryId) return null;
  return rooms.some((r) => r.id === saved) ? saved : null;
}

/** Picks the space for a new second pane. Prefers the previous space, then the first other one. */
export function pickSplitRoom(rooms: RoomLike[], primaryId: string | null, previousId?: string | null): string | null {
  if (previousId && previousId !== primaryId && rooms.some((r) => r.id === previousId)) return previousId;
  return rooms.find((r) => r.id !== primaryId && !r.hidden)?.id ?? null;
}
