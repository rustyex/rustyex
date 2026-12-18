// Mock of the reactions commands for demo mode. Same shape as ../api/reactions.ts.
import type { ReactionsApi } from "../api/reactions";
import type { ReactionView, SeenView } from "../types";
import { ME, clone, rooms, store } from "./core";

const byMessage = new Map<string, ReactionView[]>();
const seeded = new Set<string>();
const seen = new Map<string, SeenView[]>();

/** Gives some messages of a space demo reactions, once. */
function seed(roomId: string) {
  if (seeded.has(roomId)) return;
  seeded.add(roomId);
  const list = (store.get(roomId) ?? []).filter((m) => !m.parentId);
  const now = Date.now();
  list.forEach((m, i) => {
    if (i % 5 === 1 && !m.isMine) byMessage.set(m.id, [
      { emoji: "👍", personId: "u-1", created: now - 3_600_000 },
      { emoji: "👍", personId: "u-2", created: now - 25 * 60_000 },
      { emoji: "👍", personId: "u-4", created: 0 },
      { emoji: "👍", personId: "unknown:0", created: now - 60_000 },
      { emoji: "❤️", personId: "u-3", created: now - 7000 },
    ]);
    else if (i % 7 === 3) byMessage.set(m.id, [{ emoji: "🎉", personId: "u-5", created: now - 6000 }, { emoji: "🎉", personId: ME.id, created: now - 5000 }]);
  });
  const mine = list.filter((m) => m.isMine);
  const room = rooms.find((r) => r.id === roomId);
  if (mine.length > 0 && room) {
    const last = mine[mine.length - 1];
    const readers = room.isDirect && room.personId ? [room.personId] : ["u-1", "u-2", "u-4"];
    seen.set(roomId, readers.map((personId, i) => ({ personId, lastSeenId: i === 2 && list.length > 2 ? list[list.length - 1].id : last.id, lastSeenAt: now - 60_000 * (i + 1) })));
  }
}

export const reactionsMock: ReactionsApi = {
  storeReactions: async (messageId, reactions) => {
    byMessage.set(messageId, clone(reactions));
  },
  storeSeenBy: async (roomId, rows) => {
    seen.set(roomId, clone(rows.filter((r) => r.personId !== ME.id)));
  },
  reactionsFor: async (roomId) => {
    seed(roomId);
    const ids = new Set((store.get(roomId) ?? []).map((m) => m.id));
    const out: Awaited<ReturnType<ReactionsApi["reactionsFor"]>> = [];
    // A map finds the pill of a message and emoji. A search through out was slow for a long history.
    const pills = new Map<string, (typeof out)[number]>();
    for (const [messageId, list] of byMessage) {
      if (!ids.has(messageId)) continue;
      for (const r of [...list].sort((a, b) => a.created - b.created)) {
        const key = messageId + " " + r.emoji;
        const s = pills.get(key);
        const known = !r.personId.startsWith("unknown:");
        if (s) {
          s.count += 1;
          s.mine ||= r.personId === ME.id;
          if (known) { s.personIds.push(r.personId); s.times.push(r.created); }
        } else {
          const pill = { messageId, emoji: r.emoji, count: 1, personIds: known ? [r.personId] : [], times: known ? [r.created] : [], mine: r.personId === ME.id };
          pills.set(key, pill);
          out.push(pill);
        }
      }
    }
    return clone(out);
  },
  seenByFor: async (roomId) => {
    seed(roomId);
    return clone(seen.get(roomId) ?? []);
  },
};
