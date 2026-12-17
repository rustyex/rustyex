// Changes of the room list sort. The sort and the manual order live in the settings.
import { app } from "./core.svelte";
import { updateSettings } from "./settings.svelte";
import { moveInOrder, pruneOrder, sortRooms, stepInOrder, type RoomSortMode } from "./roomSort";

const currentOrder = () => app.settings.roomOrder ?? [];
const roomIds = () => app.rooms.map((r) => r.id);

/** Picks a sort. The first switch to manual order starts from the order of the recent activity, so nothing jumps. */
export function setRoomSort(mode: RoomSortMode) {
  const patch: { roomSort: string; roomOrder?: string[] } = { roomSort: mode };
  if (mode === "manual" && pruneOrder(currentOrder(), roomIds()).length === 0) {
    patch.roomOrder = sortRooms(app.rooms, { mode: "activity", order: [] }).map((r) => r.id);
  }
  void updateSettings(patch);
}

function saveOrder(order: string[]) {
  void updateSettings({ roomOrder: pruneOrder(order, roomIds()) });
}

/** Moves a room before or after another room of the same group. `group` has the ids as the list shows them. */
export function moveRoom(group: string[], id: string, targetId: string, after: boolean) {
  const next = moveInOrder(currentOrder(), group, id, targetId, after);
  if (next !== currentOrder()) saveOrder(next);
}

/** Moves a room one step up or down inside its group. */
export function stepRoom(group: string[], id: string, delta: -1 | 1) {
  const next = stepInOrder(currentOrder(), group, id, delta);
  if (next !== currentOrder()) saveOrder(next);
}
