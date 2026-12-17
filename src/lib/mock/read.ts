// Mock of the read commands for demo mode. Same shape as ../api/read.ts.
import type { ReadApi } from "../api/read";
import { rooms, store } from "./core";

export const readMock: ReadApi = {
  markRead: async (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) { room.unreadCount = 0; room.mentionCount = 0; }
  },
  markUnread: async (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    const has = (store.get(roomId) ?? []).some((m) => !m.isMine);
    if (room && has) room.unreadCount = Math.max(room.unreadCount, 1);
    return has;
  },
  setServerReadMarker: async (roomId, messageId) => {
    const room = rooms.find((r) => r.id === roomId);
    const list = (store.get(roomId) ?? []).filter((m) => !m.parentId);
    const at = list.findIndex((m) => m.id === messageId);
    if (!room || at < 0) return false;
    const unread = list.slice(at + 1).filter((m) => !m.isMine).length;
    if (unread >= room.unreadCount) return false;
    room.unreadCount = unread;
    if (unread === 0) room.mentionCount = 0;
    return true;
  },
  firstUnread: async (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    const others = (store.get(roomId) ?? []).filter((m) => !m.parentId && !m.isMine);
    if (!room || room.unreadCount <= 0 || others.length === 0) return null;
    return others[Math.max(0, others.length - room.unreadCount)].id;
  },
};
