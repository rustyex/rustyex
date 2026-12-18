// Spotlight search for spaces and people. The pure parts live here, so tests can run them.
// The index holds names only. It holds no message text.
import type { RoomView } from "./types";

export type SpotlightKind = "space" | "person";

export interface SpotlightEntry { kind: SpotlightKind; id: string; title: string; subtitle: string }
export interface SpotlightRef { kind: SpotlightKind; id: string }

export const MAX_SPOTLIGHT_ENTRIES = 2000;

type RoomLike = Pick<RoomView, "id" | "title" | "isDirect" | "teamId" | "teamName" | "personId" | "personEmail" | "description">;
type ContactLike = { id: string; name: string; email: string | null };

const key = (e: SpotlightRef) => e.kind + ":" + e.id;

/** Spaces and people for the index. A direct space gives a person. Contacts give people too. */
export function buildEntries<T extends RoomLike>(rooms: T[], contacts: ContactLike[], titleOf: (room: T) => string = (r) => r.title): SpotlightEntry[] {
  const out = new Map<string, SpotlightEntry>();
  const put = (e: SpotlightEntry) => {
    if (!e.id || !e.title.trim() || out.size >= MAX_SPOTLIGHT_ENTRIES) return;
    if (!out.has(key(e))) out.set(key(e), { ...e, title: e.title.trim(), subtitle: e.subtitle.trim() });
  };
  for (const r of rooms) {
    if (r.isDirect) {
      if (r.personId) put({ kind: "person", id: r.personId, title: titleOf(r), subtitle: r.personEmail ?? "" });
    } else {
      const where = r.teamName ? "Space in " + r.teamName : "Space";
      put({ kind: "space", id: r.id, title: titleOf(r), subtitle: r.description?.trim() ? where + ". " + r.description.trim() : where });
    }
  }
  for (const c of contacts) put({ kind: "person", id: c.id, title: c.name, subtitle: c.email ?? "" });
  return [...out.values()];
}

/** What the index holds, as a map from the item key to a fingerprint of its text. */
export type Indexed = Map<string, string>;

const fingerprint = (e: SpotlightEntry) => e.title + "\n" + e.subtitle;

/** Compares the index with the wanted entries. Returns the items to add or change, the items to remove and the new state. */
export function diffEntries(indexed: Indexed, wanted: SpotlightEntry[]): { upsert: SpotlightEntry[]; remove: SpotlightRef[]; next: Indexed } {
  const next: Indexed = new Map();
  const upsert: SpotlightEntry[] = [];
  for (const e of wanted) {
    const f = fingerprint(e);
    next.set(key(e), f);
    if (indexed.get(key(e)) !== f) upsert.push(e);
  }
  const remove: SpotlightRef[] = [];
  for (const k of indexed.keys()) {
    if (next.has(k)) continue;
    const i = k.indexOf(":");
    remove.push({ kind: k.slice(0, i) as SpotlightKind, id: k.slice(i + 1) });
  }
  return { upsert, remove, next };
}
