import { api } from "../api";
import type { MessageView, UploadFile } from "../types";
import { errText, plainText } from "../util";
import { app, notify, askConfirm } from "./core.svelte";
import { refreshThreadsSoon, inTimeline } from "./views.svelte";
import { mergeById } from "./rooms.svelte";
import { markThreadReadLocal, closeThread } from "./threads.svelte";
import { t } from "../i18n.svelte";

// ---------- sending, editing, deleting ----------

export async function send(roomId: string, text: string, parentId: string | null): Promise<boolean> {
  try {
    const msg = await api.sendMessage(roomId, text, parentId);
    addMessage(msg);
    return true;
  } catch (e) {
    notify(t("err.send", { error: errText(e) }));
    return false;
  }
}

export async function sendFiles(roomId: string, files: UploadFile[], text: string, parentId: string | null): Promise<boolean> {
  let ok = true;
  for (let i = 0; i < files.length; i++) {
    try {
      const msg = await api.sendFile(roomId, files[i], i === 0 ? text : "", parentId);
      addMessage(msg);
    } catch (e) {
      notify(t("err.upload", { name: files[i].fileName, error: errText(e) }));
      ok = false;
      break;
    }
  }
  return ok;
}

export async function editMessage(m: MessageView, text: string): Promise<boolean> {
  try {
    const updated = await api.editMessage(m.id, m.roomId, text);
    applyUpdate(updated);
    return true;
  } catch (e) {
    notify(t("err.edit", { error: errText(e) }));
    return false;
  }
}

export function requestDelete(m: MessageView) {
  askConfirm({
    title: t("confirm.deleteMsg.title"),
    body: t("confirm.deleteMsg.body"),
    label: t("common.delete"),
    danger: true,
    run: async () => {
      try {
        await api.deleteMessage(m.id);
        removeMessage(m.roomId, m.id);
      } catch (e) {
        notify(t("err.delete", { error: errText(e) }));
      }
    },
  });
}

export function removeMessage(roomId: string, messageId: string) {
  app.messages[roomId] = (app.messages[roomId] ?? []).filter((m) => m.id !== messageId);
  app.threadMessages = app.threadMessages.filter((m) => m.id !== messageId);
  app.mentions = app.mentions.filter((h) => h.message.id !== messageId);
  if (app.thread?.id === messageId) closeThread();
  refreshThreadsSoon();
}

/** Replace a known message with a newer version. */
export function applyUpdate(msg: MessageView) {
  const open = app.thread?.id === msg.id;
  // A thread that is open in the panel is read. Tell the store when a reply arrived.
  if (open && msg.threadUnread > 0) {
    markThreadReadLocal(msg);
    msg = { ...msg, threadUnread: 0 };
  }
  const list = app.messages[msg.roomId];
  const i = list ? list.findIndex((m) => m.id === msg.id) : -1;
  if (list && i >= 0) list[i] = { ...msg, replyCount: Math.max(msg.replyCount, list[i].replyCount) };
  const j = app.threadMessages.findIndex((m) => m.id === msg.id);
  if (j >= 0) app.threadMessages[j] = msg;
  if (app.thread?.id === msg.id) app.thread = { ...msg, replyCount: Math.max(msg.replyCount, app.thread.replyCount) };
  const t = app.threads.find((x) => x.parent.id === msg.id);
  if (t) t.parent = msg;
  // Replies that the timeline shows carry the parent text. Edits of the parent do not change them.
  refreshThreadsSoon();
  const h = app.mentions.find((x) => x.message.id === msg.id);
  if (h) h.message = msg;
}

/** Add a quote of a message to the draft of a composer. */
export function quoteInto(key: string, text: string) {
  const quote = text.split("\n").map((l) => "> " + l).join("\n") + "\n\n";
  const cur = app.drafts[key] ?? "";
  app.drafts[key] = cur ? cur.replace(/\s*$/, "\n\n") + quote : quote;
  requestFocus(key);
}

export function requestFocus(key: string) {
  app.focusReq = { key, n: (app.focusReq?.n ?? 0) + 1 };
}

const seenReplies = new Set<string>();

export function addMessage(msg: MessageView) {
  const room = app.rooms.find((r) => r.id === msg.roomId);
  if (room && (!room.lastActivity || msg.created > room.lastActivity)) room.lastActivity = msg.created;
  if (msg.parentId) {
    if (seenReplies.has(msg.id)) return;
    seenReplies.add(msg.id);
    const parent = app.messages[msg.roomId]?.find((m) => m.id === msg.parentId);
    const panelOpen = app.thread?.id === msg.parentId;
    if (parent) {
      parent.replyCount += 1;
      // Update the thread card at once. The MessageUpdated event of the parent confirms it.
      parent.lastReplyAt = msg.created;
      parent.lastReplyAuthor = msg.authorName;
      parent.lastReplyPreview = plainText(msg.text) || (msg.files.length ? "Sent a file" : "");
      parent.replyAuthors = [
        { id: msg.authorId, name: msg.authorName, avatar: msg.authorAvatar },
        ...parent.replyAuthors.filter((a) => a.id !== msg.authorId),
      ].slice(0, 3);
      if (!msg.isMine && !panelOpen) parent.threadUnread += 1;
    }
    if (panelOpen && !app.threadMessages.some((m) => m.id === msg.id)) {
      app.threadMessages.push(msg);
      app.thread = app.thread && { ...app.thread, replyCount: app.thread.replyCount + 1 };
    }
    if (inTimeline(msg)) {
      const list = app.messages[msg.roomId];
      if (list && !list.some((m) => m.id === msg.id)) app.messages[msg.roomId] = mergeById(list, [msg]);
    }
    refreshThreadsSoon();
    return;
  }
  if (room && !msg.isMine) {
    room.lastMessage = msg.text.slice(0, 140);
    room.lastAuthor = msg.authorName;
  }
  const list = app.messages[msg.roomId];
  if (list && !list.some((m) => m.id === msg.id)) app.messages[msg.roomId] = mergeById(list, [msg]);
}
