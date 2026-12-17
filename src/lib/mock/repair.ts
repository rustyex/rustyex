// Mock of the repair commands for demo mode. Same shape as ../api/repair.ts.
import type { RepairApi, RepairInfo } from "../api/repair";
import { delay, rooms, store } from "./core";

let cleared = false;

function info(): RepairInfo {
  const messages = cleared ? 0 : [...store.values()].reduce((n, l) => n + l.length, 0);
  const files = cleared ? 0 : [...store.values()].reduce((n, l) => n + l.filter((m) => m.files.length > 0).length, 0);
  return { messages, rooms: rooms.length, files, dbBytes: cleared ? 120_000 : 4_300_000 };
}

export const repairMock: RepairApi = {
  repairInfo: async () => delay(info(), 60),
  repairRebuildSearch: async () => { const i = info(); return delay({ messages: i.messages, files: i.files, people: 24 }, 500); },
  repairRecountUnread: async () => {
    const withUnread = rooms.filter((r) => r.unreadCount > 0);
    return delay({ roomsWithUnread: withUnread.length, totalUnread: withUnread.reduce((n, r) => n + r.unreadCount, 0), markersAdded: 0 }, 500);
  },
  // The demo keeps its data. Only the numbers drop until the page reloads.
  repairClearCache: async () => { const n = info().messages; cleared = true; return delay(n, 600); },
};
