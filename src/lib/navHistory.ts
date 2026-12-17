// History of the spaces and views a user visited. The title bar back and forward buttons step through it.

export interface NavEntry {
  view: string;
  /** The selected space. Null for views other than messaging, or when no space is selected. */
  roomId: string | null;
}

export interface NavHistory {
  entries: NavEntry[];
  /** Index of the current entry. -1 while the history is empty. */
  index: number;
}

export const MAX_HISTORY = 100;

export const emptyHistory = (): NavHistory => ({ entries: [], index: -1 });

const same = (a: NavEntry, b: NavEntry) => a.view === b.view && a.roomId === b.roomId;

/** Records a visit. A visit to the current entry changes nothing. A new visit drops the forward entries. */
export function visit(h: NavHistory, e: NavEntry): void {
  if (h.index >= 0 && same(h.entries[h.index], e)) return;
  h.entries.splice(h.index + 1);
  h.entries.push({ ...e });
  if (h.entries.length > MAX_HISTORY) h.entries.splice(0, h.entries.length - MAX_HISTORY);
  h.index = h.entries.length - 1;
}

export const canBack = (h: NavHistory) => h.index > 0;
export const canForward = (h: NavHistory) => h.index >= 0 && h.index < h.entries.length - 1;

/** Moves one entry back. Returns the new current entry, or null at the start. */
export function back(h: NavHistory): NavEntry | null {
  if (!canBack(h)) return null;
  h.index -= 1;
  return h.entries[h.index];
}

/** Moves one entry forward. Returns the new current entry, or null at the end. */
export function forward(h: NavHistory): NavEntry | null {
  if (!canForward(h)) return null;
  h.index += 1;
  return h.entries[h.index];
}

/** Removes the entries of spaces that no longer exist. The current entry stays when it still points at a valid one. */
export function prune(h: NavHistory, exists: (roomId: string) => boolean): void {
  const cur = h.entries[h.index];
  const kept: NavEntry[] = [];
  let index = -1;
  h.entries.forEach((e, i) => {
    if (e.roomId && !exists(e.roomId)) return;
    const prev = kept[kept.length - 1];
    if (prev && same(prev, e)) { if (i <= h.index) index = kept.length - 1; return; }
    kept.push(e);
    if (i <= h.index) index = kept.length - 1;
  });
  h.entries = kept;
  h.index = cur && kept.length ? Math.max(0, index) : kept.length - 1;
}
