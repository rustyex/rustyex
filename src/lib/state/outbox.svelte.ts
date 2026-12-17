// State of the outbox. It lists the messages that wait to be sent and keeps the list fresh.
// Call startOutbox() when the session is ready. The list also refreshes after each command here.
import { api, onCoreEvent } from "../api";
import type { MessageView, OutboxView, UploadFile } from "../types";
import { app, dismissToast, notify } from "./core.svelte";
import { holdDueAt, undoToastText } from "./undoSend";
import { errText } from "../util";
import { hour12 } from "../timefmt.svelte";

export const outbox = $state<{ items: OutboxView[]; loaded: boolean }>({ items: [], loaded: false });

/** Ids of outbox items that wait for the undo delay. */
export const held = $state<Record<string, true>>({});

let unlisten: (() => void) | null = null;
let starting: Promise<void> | null = null;
let tick: ReturnType<typeof setInterval> | null = null;

export async function refreshOutbox() {
  try {
    outbox.items = await api.outbox();
    outbox.loaded = true;
  } catch {
    // Not logged in yet. The next event tries again.
  }
}

/** Listens for changes and refreshes the list. Safe to call more than once. */
export function startOutbox(): Promise<void> {
  starting ??= (async () => {
    await refreshOutbox();
    unlisten = await onCoreEvent((e) => {
      if (e.kind === "outboxChanged" || e.kind === "connectionChanged") void refreshOutbox();
    });
    // Scheduled times pass without an event. The clock text needs a refresh too.
    tick = setInterval(() => {
      if (outbox.items.length > 0) void refreshOutbox();
    }, 15_000);
  })();
  return starting;
}

export function stopOutbox() {
  unlisten?.();
  unlisten = null;
  if (tick) clearInterval(tick);
  tick = null;
  starting = null;
}

/** Puts a message in the outbox. Pass dueAt as an RFC 3339 string to schedule it. Returns null on an error. */
export async function queueMessage(
  roomId: string,
  markdown: string,
  opts: { files?: UploadFile[]; parentId?: string | null; dueAt?: string | null } = {},
): Promise<OutboxView | null> {
  void startOutbox();
  try {
    const item = await api.queueMessage(roomId, opts.parentId ?? null, markdown, opts.files ?? [], opts.dueAt ?? null);
    await refreshOutbox();
    return item;
  } catch (e) {
    app.toasts.push({ id: Date.now() + Math.random(), text: errText(e) });
    return null;
  }
}

/**
 * Holds a text message in the outbox for the undo delay and shows a toast with Undo.
 * Undo removes the message and puts the text back into the draft of the key.
 * Returns true when the outbox took the message.
 */
export async function sendHeld(roomId: string, markdown: string, parentId: string | null, seconds: number, restore: { key: string; text: string }): Promise<boolean> {
  const item = await queueMessage(roomId, markdown, { parentId, dueAt: holdDueAt(Date.now(), seconds).toISOString() });
  if (!item) return false;
  held[item.id] = true;
  const toast = notify(undoToastText(seconds), { label: "Undo", run: () => void undoHeld(item.id, restore) });
  setTimeout(() => {
    dismissToast(toast);
    delete held[item.id];
  }, seconds * 1000);
  return true;
}

/** Takes a held message back. Too late when the send has started. */
async function undoHeld(id: string, restore: { key: string; text: string }) {
  const current = outbox.items.find((i) => i.id === id);
  if (!current || current.state === "sending") {
    notify("Too late. The message is on its way.");
    return;
  }
  await cancelOutbox(id);
  delete held[id];
  const draft = app.drafts[restore.key] ?? "";
  app.drafts[restore.key] = draft.trim() ? restore.text + "\n" + draft : restore.text;
  app.focusReq = { key: restore.key, n: Date.now() };
}

export async function cancelOutbox(id: string) {
  outbox.items = outbox.items.filter((i) => i.id !== id);
  try {
    await api.cancelOutbox(id);
  } finally {
    await refreshOutbox();
  }
}

/** "Send now" for a scheduled message and "Retry" for a failed one. */
export async function sendOutboxNow(id: string) {
  const item = outbox.items.find((i) => i.id === id);
  if (item) item.state = "queued";
  try {
    await api.sendOutboxNow(id);
  } catch (e) {
    app.toasts.push({ id: Date.now() + Math.random(), text: errText(e) });
  } finally {
    await refreshOutbox();
  }
}

/** The unsent messages of one message list. The key is the room id or the thread parent id. */
export function pendingFor(scopeKey: string): OutboxView[] {
  return outbox.items.filter((i) => (i.parentId ?? i.roomId) === scopeKey);
}

/** A message view for an outbox item. MessageList can render it. OutboxRow shows its state. */
export function outboxMessage(item: OutboxView): MessageView {
  return {
    id: "outbox:" + item.id, roomId: item.roomId, parentId: item.parentId, authorId: app.me?.id ?? "", authorName: app.me?.displayName ?? "Me",
    authorAvatar: app.me?.avatar ?? null, text: item.markdown, html: null, files: [], created: item.dueAt ?? item.created, edited: false, isMine: true,
    replyCount: 0, mentionsMe: false, threadUnread: 0, lastReplyAt: null, lastReplyAuthor: null, lastReplyPreview: null, replyAuthors: [],
    parentAuthor: null, parentPreview: null,
  };
}

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: hour12() });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

/** "Sending", "Scheduled for 9:00 AM", "Scheduled for Tue, Dec 22, 9:00 AM", "Waiting for the network" or the error. */
export function outboxLabel(item: OutboxView): string {
  if (held[item.id] && item.state !== "failed" && item.state !== "sending") return "Sending in a moment";
  if (item.state === "failed") return "Not sent. " + (item.error ?? "Webex refused the message.");
  if (item.state === "sending") return "Sending";
  if (item.state === "scheduled" && item.dueAt) {
    const d = new Date(item.dueAt);
    const today = d.toDateString() === new Date().toDateString();
    return "Scheduled for " + (today ? clock(d) : dayFmt.format(d) + ", " + clock(d));
  }
  if (item.late) return "Late, waiting for the network";
  return app.conn === "offline" ? "Waiting for the network" : "Sending";
}
