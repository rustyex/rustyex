// Local space states. A space can be archived until new activity, or marked low priority.
// Both stay on this computer. Webex does not know them. Pure logic.

export interface SpaceStates {
  /** Space id to the last activity time at the moment of archiving. */
  archived: Record<string, string>;
  /** Ids of spaces with low priority. */
  low: string[];
}

export const EMPTY_STATES: SpaceStates = { archived: {}, low: [] };

type RoomLike = { id: string; lastActivity: string | null };

/** Archives a space. Later activity brings it back. A space without activity time uses an empty time. */
export function archiveRoom(s: SpaceStates, room: RoomLike): SpaceStates {
  return { ...s, archived: { ...s.archived, [room.id]: room.lastActivity ?? "" } };
}

export function unarchiveRoom(s: SpaceStates, id: string): SpaceStates {
  if (!(id in s.archived)) return s;
  const archived = { ...s.archived };
  delete archived[id];
  return { ...s, archived };
}

/** True while the space has no activity after the archive time. */
export function isArchived(s: SpaceStates, room: RoomLike): boolean {
  const at = s.archived[room.id];
  return at !== undefined && (room.lastActivity ?? "") <= at;
}

export const isLowPriority = (s: SpaceStates, id: string): boolean => s.low.includes(id);

export function setLowPriority(s: SpaceStates, id: string, on: boolean): SpaceStates {
  const has = s.low.includes(id);
  if (on === has) return s;
  return { ...s, low: on ? [...s.low, id] : s.low.filter((x) => x !== id) };
}

/** Drops states of spaces that do not exist any more and archive marks that new activity made obsolete. */
export function pruneStates(s: SpaceStates, rooms: RoomLike[]): SpaceStates {
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const archived: Record<string, string> = {};
  for (const [id, at] of Object.entries(s.archived)) {
    const r = byId.get(id);
    if (r && (r.lastActivity ?? "") <= at) archived[id] = at;
  }
  return { archived, low: s.low.filter((id) => byId.has(id)) };
}

/** Rooms that the list shows. An archived space is out. */
export function activeRooms<T extends RoomLike>(s: SpaceStates, rooms: T[]): T[] {
  return rooms.filter((r) => !isArchived(s, r));
}

export function archivedRooms<T extends RoomLike>(s: SpaceStates, rooms: T[]): T[] {
  return rooms.filter((r) => isArchived(s, r));
}

/** A low priority space shows no unread badge. This returns a copy with the counts at 0. */
export function quietCounts<T extends { id: string; unreadCount: number; mentionCount: number }>(s: SpaceStates, room: T): T {
  if (!isLowPriority(s, room.id) || (room.unreadCount === 0 && room.mentionCount === 0)) return room;
  return { ...room, unreadCount: 0, mentionCount: 0 };
}

/** Reads the stored text. Broken data gives the empty states. */
export function parseSpaceStates(raw: string | null): SpaceStates {
  if (!raw) return EMPTY_STATES;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return EMPTY_STATES; }
  if (!data || typeof data !== "object") return EMPTY_STATES;
  const d = data as Record<string, unknown>;
  const archived: Record<string, string> = {};
  if (d.archived && typeof d.archived === "object" && !Array.isArray(d.archived)) {
    for (const [id, at] of Object.entries(d.archived)) if (typeof at === "string") archived[id] = at;
  }
  const low = Array.isArray(d.low) ? [...new Set(d.low.filter((x): x is string => typeof x === "string"))] : [];
  return { archived, low };
}
