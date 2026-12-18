// Local space states. Archive until new activity and low priority. They stay on this computer, in local storage.
import { app, notify } from "./core.svelte";
import { activeRooms, archiveRoom, archivedRooms, isArchived, isLowPriority, parseSpaceStates, pruneStates, quietCounts, setLowPriority, unarchiveRoom, type SpaceStates } from "../spaceStates";
import type { RoomView } from "../types";

const KEY = "rustyex.spaceStates";

function read(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export const spaceStates = $state<{ s: SpaceStates }>({ s: parseSpaceStates(read()) });

function put(next: SpaceStates) {
  spaceStates.s = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

export const roomArchived = (room: Pick<RoomView, "id" | "lastActivity">): boolean => isArchived(spaceStates.s, room);
export const roomLow = (id: string): boolean => isLowPriority(spaceStates.s, id);
export const lowIds = (): Set<string> => new Set(spaceStates.s.low);

/** Spaces that the list and the counts use. Archived spaces are out. */
export const unarchivedRooms = (rooms: RoomView[]): RoomView[] => activeRooms(spaceStates.s, rooms);
/** Spaces for the inbox. Archived spaces are out and low priority spaces have no unread counts. */
export const inboxSourceRooms = (rooms: RoomView[] = app.rooms): RoomView[] => unarchivedRooms(rooms).map((x) => quietCounts(spaceStates.s, x));
export const archivedList = (rooms: RoomView[] = app.rooms): RoomView[] => archivedRooms(spaceStates.s, rooms);

/** Archives a space. The next message brings it back. */
export function archiveSpace(roomId: string) {
  const room = app.rooms.find((r) => r.id === roomId);
  if (!room) return;
  put(archiveRoom(spaceStates.s, room));
  if (app.selectedId === roomId) app.selectedId = null;
  notify("Archived. The space returns with the next message.", { label: "Undo", run: () => unarchiveSpace(roomId) });
}

export function unarchiveSpace(roomId: string) {
  put(unarchiveRoom(spaceStates.s, roomId));
}

export function setSpaceLow(roomId: string, on: boolean) {
  put(setLowPriority(spaceStates.s, roomId, on));
  notify(on ? "Low priority. The space stays at the bottom and shows no badge." : "Normal priority.");
}

/** A new message brings an archived space back. */
export function wakeSpace(roomId: string) {
  if (roomId in spaceStates.s.archived) unarchiveSpace(roomId);
}

/** Drops states of spaces that are gone. Call it after the space list loaded. */
export function pruneSpaceStates(rooms: RoomView[]) {
  if (rooms.length === 0) return;
  const next = pruneStates(spaceStates.s, rooms);
  if (JSON.stringify(next) !== JSON.stringify(spaceStates.s)) put(next);
}
