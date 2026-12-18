// Windowing of the room list. The list renders only the items near the visible part.
// The items have one height per kind. The sidebar measures the heights after render.
import type { RoomView } from "../types";
import type { RoomGroup, Section } from "./sections.svelte";

export type ItemKind = "head" | "group" | "room";

export type ListItem =
  | { kind: "head"; key: string; section: Section; open: boolean }
  | { kind: "group"; key: string; section: Section; group: RoomGroup }
  | { kind: "room"; key: string; section: Section; group: RoomGroup; room: RoomView };

/** Heights in px before the first measurement. A comfortable room row is 60 px. */
export const DEFAULT_HEIGHTS: Record<ItemKind, number> = { head: 37, group: 28, room: 60 };

/**
 * Flattens the sections into one list. A collapsed section has only its head.
 * A group with a title gets an item. Folder groups always have one, so an empty folder keeps its note.
 */
export function flattenSections(sections: Section[], collapsed: Record<string, boolean>): ListItem[] {
  const out: ListItem[] = [];
  for (const section of sections) {
    const open = !collapsed[section.key];
    out.push({ kind: "head", key: "h:" + section.key, section, open });
    if (!open) continue;
    for (const group of section.groups) {
      if (group.title) out.push({ kind: "group", key: "g:" + section.key + ":" + group.title, section, group });
      for (const room of group.rooms) out.push({ kind: "room", key: "r:" + section.key + ":" + room.id, section, group, room });
    }
  }
  return out;
}

/** Top offsets of the items. The last entry is the total height. */
export function offsetsOf(items: readonly ListItem[], height: (item: ListItem) => number): number[] {
  const out = new Array<number>(items.length + 1);
  out[0] = 0;
  for (let i = 0; i < items.length; i++) out[i + 1] = out[i] + height(items[i]);
  return out;
}

/** The index of the item at the pixel offset y. */
export function indexAt(offsets: readonly number[], y: number): number {
  let lo = 0;
  let hi = offsets.length - 2;
  if (hi < 0) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The items to render, from start to end exclusive. overscan is extra space in px above and below the view.
 * An empty list gives 0 to 0. A scroll position past the end counts as the end, so a list that just got shorter still fills the view.
 */
export function visibleRange(offsets: readonly number[], scrollTop: number, viewport: number, overscan: number): { start: number; end: number } {
  const n = offsets.length - 1;
  if (n <= 0) return { start: 0, end: 0 };
  const y = Math.max(0, Math.min(scrollTop, offsets[n] - viewport));
  const start = indexAt(offsets, Math.max(0, y - overscan));
  const end = Math.min(n, indexAt(offsets, y + viewport + overscan) + 1);
  return { start, end };
}
