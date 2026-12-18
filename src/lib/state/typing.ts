// Who types in which space. Pure helpers. The state file adds the timer.
import { t as tr } from "../i18n.svelte";

/** A typing frame counts for this long. */
export const TYPING_MS = 10_000;

export interface Typer { name: string; at: number }
export type TypingMap = Record<string, Record<string, Typer>>;

/** Records that a person types in a space. Returns a new map. */
export function addTyper(map: TypingMap, roomId: string, personId: string, name: string, now: number): TypingMap {
  return { ...map, [roomId]: { ...map[roomId], [personId]: { name, at: now } } };
}

/** Removes a person from a space, for example after their message arrived. */
export function removeTyper(map: TypingMap, roomId: string, personId: string): TypingMap {
  const room = map[roomId];
  if (!room || !(personId in room)) return map;
  const { [personId]: _gone, ...rest } = room;
  return { ...map, [roomId]: rest };
}

/** Removes all entries older than TYPING_MS. Returns the same map when nothing expired. */
export function pruneTypers(map: TypingMap, now: number): TypingMap {
  let changed = false;
  const out: TypingMap = {};
  for (const [roomId, room] of Object.entries(map)) {
    const kept = Object.fromEntries(Object.entries(room).filter(([, t]) => now - t.at < TYPING_MS));
    if (Object.keys(kept).length !== Object.keys(room).length) changed = true;
    if (Object.keys(kept).length > 0) out[roomId] = kept;
    else if (Object.keys(room).length > 0) changed = true;
  }
  return changed ? out : map;
}

/** Names of the people who type in a space, oldest first. */
export function typerNames(map: TypingMap, roomId: string, now: number): string[] {
  return Object.values(map[roomId] ?? {})
    .filter((t) => now - t.at < TYPING_MS)
    .sort((a, b) => a.at - b.at)
    .map((t) => t.name);
}

/** The line under the message list. Empty when nobody types. */
export function typingText(names: string[]): string {
  const first = (n: string) => n.split(" ")[0] || n;
  if (names.length === 0) return "";
  if (names.length === 1) return tr("logic.typing.single", { name: first(names[0]) });
  if (names.length === 2) return tr("logic.typing.two", { first: first(names[0]), second: first(names[1]) });
  return tr("logic.typing.many");
}
