// Mock of the saved commands for demo mode. Same shape as ../api/saved.ts.
import type { SavedApi } from "../api/saved";
import type { MessageView, SavedItem, SavedKind } from "../types";
import { clone, delay, rooms, seedRoom, store, threads } from "./core";
import { plain } from "./core";

interface Row { messageId: string; roomId: string; kind: SavedKind; dueAt: number | null; created: number; remoteId: string | null; fired: boolean; missed: boolean }

const rows: Row[] = [];
let seeded = false;

function findMessage(id: string): MessageView | undefined {
  for (const list of store.values()) { const m = list.find((x) => x.id === id); if (m) return m; }
  for (const list of threads.values()) { const m = list.find((x) => x.id === id); if (m) return m; }
  return undefined;
}

/** Fills the demo with a few items on the first call. */
function seed() {
  if (seeded) return;
  seeded = true;
  const now = Date.now();
  const picks: MessageView[] = [];
  for (const room of rooms.slice(0, 4)) {
    if (!store.has(room.id)) seedRoom(room);
    const list = (store.get(room.id) ?? []).filter((m) => !m.isMine);
    if (list.length > 3) picks.push(list[list.length - 2], list[list.length - 4]);
  }
  const plan: [SavedKind, number | null, boolean][] = [
    ["flag", null, false], ["flag", null, false], ["flag", null, false],
    ["reminder", now - 5 * 60_000, true], ["reminder", now + 2 * 3_600_000, false],
    ["later", null, false], ["later", null, false],
  ];
  plan.forEach(([kind, dueAt, fired], i) => {
    const m = picks[i];
    if (m) rows.push({ messageId: m.id, roomId: m.roomId, kind, dueAt, created: now - (i + 1) * 3_600_000, remoteId: null, fired, missed: false });
  });
}

function item(r: Row): SavedItem {
  const m = findMessage(r.messageId);
  const room = rooms.find((x) => x.id === r.roomId);
  return {
    messageId: r.messageId, roomId: r.roomId, parentId: m?.parentId ?? null, kind: r.kind,
    dueAt: r.dueAt === null ? null : new Date(r.dueAt).toISOString(), created: new Date(r.created).toISOString(),
    remoteId: r.remoteId, roomTitle: room?.title ?? null, authorName: m?.authorName ?? null,
    text: m ? plain(m.text).slice(0, 140) : "", deleted: !m, due: r.fired, missed: r.missed,
  };
}

export const savedMock: SavedApi = {
  saveMessage: async (messageId, kind, dueAt = null, roomId = null) => {
    seed();
    const m = findMessage(messageId);
    const room = m?.roomId ?? roomId;
    if (!room) throw new Error("the message is not cached and no space was given");
    if (kind === "reminder" && !dueAt) throw new Error("a reminder needs a time");
    const at = kind === "reminder" && dueAt ? new Date(dueAt).getTime() : null;
    const old = rows.findIndex((r) => r.messageId === messageId && r.kind === kind);
    const row: Row = { messageId, roomId: room, kind, dueAt: at, created: Date.now(), remoteId: null, fired: false, missed: false };
    if (old >= 0) rows[old] = row; else rows.push(row);
  },
  unsaveMessage: async (messageId, kind) => {
    const i = rows.findIndex((r) => r.messageId === messageId && r.kind === kind);
    if (i >= 0) rows.splice(i, 1);
  },
  saved: async (kind = null) => {
    seed();
    const list = rows.filter((r) => !kind || r.kind === kind).map(item);
    list.sort((a, b) => Number(b.kind === "reminder") - Number(a.kind === "reminder")
      || (a.dueAt ?? "").localeCompare(b.dueAt ?? "") || b.created.localeCompare(a.created));
    return delay(clone(list), 60);
  },
  setRemoteFlag: async (messageId, remoteId) => {
    const r = rows.find((x) => x.messageId === messageId && x.kind === "flag");
    if (r) r.remoteId = remoteId;
  },
  fireDueReminders: async () => {
    seed();
    const now = Date.now();
    const out = rows.filter((r) => r.kind === "reminder" && !r.fired && r.dueAt !== null && r.dueAt <= now);
    for (const r of out) { r.fired = true; r.missed = now - (r.dueAt ?? now) > 120_000; }
    return clone(out.map(item));
  },
};
