// Sort of the room list. Pure code, so tests can run it without the UI.
import type { RoomView } from "../types";

export type RoomSortMode = "activity" | "unread" | "name" | "manual";

export const ROOM_SORTS: { id: RoomSortMode; label: string }[] = [
  { id: "activity", label: "Recent activity" },
  { id: "unread", label: "Unread first" },
  { id: "name", label: "Name" },
  { id: "manual", label: "Manual order" },
];

export interface RoomSort { mode: RoomSortMode; order: string[] }

export const DEFAULT_SORT: RoomSort = { mode: "activity", order: [] };

/** Reads the sort from the settings. A value that is not known means "activity". */
export function roomSortOf(s: { roomSort?: string; roomOrder?: string[] }): RoomSort {
  const mode = ROOM_SORTS.some((m) => m.id === s.roomSort) ? (s.roomSort as RoomSortMode) : "activity";
  return { mode, order: Array.isArray(s.roomOrder) ? s.roomOrder : [] };
}

const byActivity = (a: RoomView, b: RoomView) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "");
const byName = (a: RoomView, b: RoomView) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });

/** Returns a sorted copy. Ties fall back to the recent activity. */
export function sortRooms(rooms: RoomView[], sort: RoomSort): RoomView[] {
  const list = [...rooms];
  switch (sort.mode) {
    case "unread":
      return list.sort((a, b) => Number(b.unreadCount > 0) - Number(a.unreadCount > 0) || byActivity(a, b));
    case "name":
      return list.sort((a, b) => byName(a, b) || byActivity(a, b));
    case "manual": {
      const at = new Map(sort.order.map((id, i) => [id, i]));
      // A room that is not in the order yet is new. It goes on top, by activity.
      return list.sort((a, b) => {
        const ia = at.get(a.id), ib = at.get(b.id);
        if (ia === undefined && ib === undefined) return byActivity(a, b);
        if (ia === undefined) return -1;
        if (ib === undefined) return 1;
        return ia - ib;
      });
    }
    default:
      return list.sort(byActivity);
  }
}

/**
 * Moves one room next to another inside a group of rooms that the list shows together.
 * `group` has the ids in the displayed order. Returns the new full order.
 * Rooms outside the group keep their place. Rooms that are in the group but not in `order` are added on top.
 */
export function moveInOrder(order: string[], group: string[], id: string, targetId: string, after: boolean): string[] {
  if (id === targetId || !group.includes(id) || !group.includes(targetId)) return order;
  const without = group.filter((g) => g !== id);
  const at = without.indexOf(targetId) + (after ? 1 : 0);
  const moved = [...without.slice(0, at), id, ...without.slice(at)];
  const inGroup = new Set(group);
  const full = [...group.filter((g) => !order.includes(g)), ...order];
  let k = 0;
  return full.map((o) => (inGroup.has(o) ? moved[k++] : o));
}

/** Moves a room one step up or down inside its group. Returns the new order, or the old one at the edge. */
export function stepInOrder(order: string[], group: string[], id: string, delta: -1 | 1): string[] {
  const i = group.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= group.length) return order;
  return moveInOrder(order, group, id, group[j], delta > 0);
}

/** Drops ids of rooms that do not exist any more. */
export function pruneOrder(order: string[], existing: string[]): string[] {
  const keep = new Set(existing);
  return order.filter((id) => keep.has(id));
}
