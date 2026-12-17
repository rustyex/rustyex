// Local pins. A pin keeps a copy of a message in a list of its space.
// Pins stay on this computer. Other people in the space do not see them. Pure logic.

export interface Pin {
  id: string;
  roomId: string;
  parentId: string | null;
  authorName: string;
  text: string;
  created: string;
  pinnedAt: string;
}
export type PinMap = Record<string, Pin[]>;

/** The most pins one space can have. */
export const MAX_PINS = 50;
const MAX_TEXT = 600;

type Source = { id: string; roomId: string; parentId: string | null; authorName: string; text: string; created: string };

export function makePin(m: Source, now = new Date()): Pin {
  const text = m.text.trim();
  return {
    id: m.id,
    roomId: m.roomId,
    parentId: m.parentId,
    authorName: m.authorName,
    text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + "…" : text,
    created: m.created,
    pinnedAt: now.toISOString(),
  };
}

export const isPinned = (list: Pin[], id: string) => list.some((p) => p.id === id);

/** Adds a pin at the top. A message that is pinned already moves to the top. */
export function addPin(list: Pin[], pin: Pin): Pin[] {
  return [pin, ...list.filter((p) => p.id !== pin.id)].slice(0, MAX_PINS);
}

export const removePin = (list: Pin[], id: string): Pin[] => list.filter((p) => p.id !== id);

/** Reads the stored text. Broken data gives an empty map. */
export function parsePins(raw: string | null): PinMap {
  if (!raw) return {};
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return {}; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: PinMap = {};
  for (const [roomId, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue;
    const clean = list
      .filter((p): p is Pin => !!p && typeof p.id === "string" && typeof p.text === "string" && typeof p.created === "string" && typeof p.pinnedAt === "string")
      .map((p) => ({ id: p.id, roomId, parentId: typeof p.parentId === "string" ? p.parentId : null, authorName: String(p.authorName ?? ""), text: p.text, created: p.created, pinnedAt: p.pinnedAt }));
    if (clean.length > 0) out[roomId] = clean.slice(0, MAX_PINS);
  }
  return out;
}
