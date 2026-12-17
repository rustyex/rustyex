// Mock of the messages commands for demo mode. Same shape as ../api/messages.ts.
import type { ThreadView } from "../types";
import type { MessagesApi } from "../api/messages";
import { rooms, store, threads, threadNew, FILES, view, timelineOf, emit, delay, findMessage, mockMessage, pushMessage, announceReply, previewStore } from "./core";

let uploads = 0;

export const messagesMock: MessagesApi = {
  messages: (roomId, withReplies = false) => delay(timelineOf(roomId, withReplies).slice(-40).map(view)),
  loadOlder: (roomId, before, withReplies = false) => {
    const all = timelineOf(roomId, withReplies);
    const cut = before ? all.filter((m) => m.created < before) : all;
    return delay(cut.slice(-30).map(view), 300);
  },
  thread: (parentId) => delay((threads.get(parentId) ?? []).map(view)),
  threads: async () => {
    const out: ThreadView[] = [];
    for (const room of rooms) {
      for (const p of store.get(room.id) ?? []) {
        const rs = threads.get(p.id);
        if (!rs?.length) continue;
        out.push({ parent: view(p), roomTitle: room.title, lastActivity: rs[rs.length - 1].created, replies: rs.slice(-3).map(view) });
      }
    }
    out.sort((a, b) => Number(b.parent.threadUnread > 0) - Number(a.parent.threadUnread > 0) || b.lastActivity.localeCompare(a.lastActivity));
    return delay(out.slice(0, 100), 150);
  },
  markThreadRead: async (parentId) => {
    threadNew.delete(parentId);
    const parent = findMessage(parentId);
    setTimeout(() => {
      if (parent) emit({ kind: "messageUpdated", message: view(parent) });
      emit({ kind: "roomsChanged" });
    }, 50);
  },
  sendMessage: async (roomId, markdown, parentId = null) => {
    const msg = mockMessage(roomId, parentId, markdown, []);
    pushMessage(msg);
    announceReply(msg);
    return delay(view(msg), 150);
  },
  sendFile: async (roomId, file, markdown = "", parentId = null) => {
    const url = "https://files.example.com/v1/contents/upload-" + ++uploads + "-" + encodeURIComponent(file.fileName);
    FILES[url] = { url, name: file.fileName, size: Math.floor((file.dataBase64.length * 3) / 4), mimeType: file.mimeType };
    if (file.mimeType.startsWith("image/") || file.mimeType.startsWith("audio/")) previewStore.set(url, "data:" + file.mimeType + ";base64," + file.dataBase64);
    const msg = mockMessage(roomId, parentId, markdown, [url]);
    pushMessage(msg);
    announceReply(msg);
    return delay(view(msg), 300);
  },
  editMessage: async (messageId, _roomId, markdown) => {
    const m = findMessage(messageId);
    if (!m) throw "Message not found.";
    m.text = markdown.replace(/<@personId:[^|>]+\|([^>]*)>/g, "$1");
    m.html = null;
    m.edited = true;
    const copy = view(m);
    setTimeout(() => emit({ kind: "messageUpdated", message: copy }), 400);
    return delay(copy, 150);
  },
  deleteMessage: async (messageId) => {
    for (const [roomId, list] of store) {
      const i = list.findIndex((m) => m.id === messageId);
      if (i >= 0) { list.splice(i, 1); setTimeout(() => emit({ kind: "messageRemoved", messageId, roomId }), 200); return; }
    }
    for (const list of threads.values()) {
      const i = list.findIndex((m) => m.id === messageId);
      if (i >= 0) { list.splice(i, 1); return; }
    }
  },
};
