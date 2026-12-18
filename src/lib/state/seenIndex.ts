// Places each reader of a space under the newest top-level message that they read.
// The server gives lastSeenId and lastSeenDate per person. The id can point to a thread reply,
// a deleted message or a message outside the loaded page. Then the date decides the place.
import type { MessageView, SeenView } from "../types";

export interface SeenMessage { id: string; parentId: string | null; created: string }

/** Readers by message id. Messages must be in time order, oldest first. */
export function placeReaders(messages: readonly SeenMessage[], seen: readonly SeenView[]): Map<string, SeenView[]> {
  const out = new Map<string, SeenView[]>();
  const top = messages.filter((m) => !m.parentId);
  if (top.length === 0) return out;
  const ids = new Set(top.map((m) => m.id));
  const times = top.map((m) => Date.parse(m.created));
  const oldest = times[0];
  for (const s of seen) {
    let at: string | null = null;
    if (s.lastSeenId && ids.has(s.lastSeenId)) at = s.lastSeenId;
    else if (s.lastSeenAt !== null && !(s.lastSeenAt < oldest)) {
      // The newest top-level message that is not newer than the read time.
      for (let i = top.length - 1; i >= 0; i--) {
        if (!(times[i] > s.lastSeenAt)) { at = top[i].id; break; }
      }
    }
    if (!at) continue;
    const list = out.get(at);
    if (list) list.push(s);
    else out.set(at, [s]);
  }
  return out;
}

const cache = new WeakMap<readonly SeenView[], { msgs: readonly MessageView[]; idx: Map<string, SeenView[]> }>();

/** Cached placeReaders for one space. A new seen list or a new message list builds a new index. */
export function readersIndex(messages: readonly MessageView[], seen: readonly SeenView[]): Map<string, SeenView[]> {
  const hit = cache.get(seen);
  if (hit && hit.msgs === messages) return hit.idx;
  const idx = placeReaders(messages, seen);
  cache.set(seen, { msgs: messages, idx });
  return idx;
}
