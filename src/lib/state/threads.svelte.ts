import { api } from "../api";
import type { MessageView } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";

export async function openThread(msg: MessageView) {
  app.thread = msg.threadUnread > 0 ? { ...msg, threadUnread: 0 } : msg;
  app.threadMessages = [];
  markThreadReadLocal(msg);
  try {
    const replies = await api.thread(msg.id);
    if (app.thread?.id === msg.id) app.threadMessages = replies;
  } catch (e) {
    notify(errText(e));
  }
}

/** Opens the thread of a reply or a parent. Uses the parent from the timeline when it is loaded. */
export async function openThreadOf(m: MessageView) {
  if (!m.parentId) return openThread(m);
  const parent = app.messages[m.roomId]?.find((x) => x.id === m.parentId);
  if (parent) return openThread(parent);
  // The parent is not loaded. Show what we know about it.
  const stub = app.threads.find((t) => t.parent.id === m.parentId)?.parent;
  return openThread(stub ?? {
    ...m, id: m.parentId, parentId: null, authorName: m.parentAuthor ?? "Message", authorId: m.parentAuthor ?? m.parentId,
    authorAvatar: null, text: m.parentPreview ?? "", html: null, files: [], isMine: false, edited: false, replyCount: 1,
    mentionsMe: false, threadUnread: 0, parentAuthor: null, parentPreview: null,
  });
}

/** Marks a thread as read at once in the UI and in the store. */
export function markThreadReadLocal(parent: MessageView) {
  if (parent.threadUnread <= 0) return;
  const room = app.rooms.find((r) => r.id === parent.roomId);
  if (room) {
    room.unreadCount = Math.max(0, room.unreadCount - parent.threadUnread);
    room.threadUnread = Math.max(0, room.threadUnread - parent.threadUnread);
  }
  const card = app.messages[parent.roomId]?.find((m) => m.id === parent.id);
  if (card) card.threadUnread = 0;
  const entry = app.threads.find((t) => t.parent.id === parent.id);
  if (entry) entry.parent.threadUnread = 0;
  api.markThreadRead(parent.id).catch((e) => notify(errText(e)));
}

export function closeThread() {
  app.thread = null;
  app.threadMessages = [];
}
