// "Remind me if nobody replies" and the Unanswered list. Everything stays on this computer.
import { api, isTauri } from "../api";
import type { MessageView } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { jumpToMessage } from "./rooms.svelte";
import { muted } from "./quiet.svelte";
import { displayTitle } from "./spaceTitle";
import { addWatch, answeredBy, dueWatches, hasReply, makeWatch, parseIdSet, parseWatches, removeWatch, unansweredOf, type Unanswered, type Watch } from "../noReply";

const WATCH_KEY = "rustyex.noReply";
const DISMISS_KEY = "rustyex.unansweredDismissed";
const POLL_MS = 30_000;
/** The Unanswered list reads at most this many recent spaces. */
const MAX_ROOMS = 60;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

export const watches = $state<{ list: Watch[] }>({ list: parseWatches(read(WATCH_KEY)) });
export const unanswered = $state<{ items: Unanswered<MessageView>[]; loading: boolean; loaded: boolean }>({ items: [], loading: false, loaded: false });

let dismissed = new Set(parseIdSet(read(DISMISS_KEY)));

function putWatches(list: Watch[]) {
  watches.list = list;
  write(WATCH_KEY, list);
}

export const isWatched = (messageId: string): boolean => watches.list.some((w) => w.id === messageId);

/** Starts a watch on a message that I sent. */
export function watchForReply(m: MessageView, at: Date) {
  if (!(at.getTime() > Date.now())) { notify("Pick a time in the future."); return; }
  const room = app.rooms.find((r) => r.id === m.roomId);
  putWatches(addWatch(watches.list, makeWatch(m, room ? displayTitle(room) : "", at)));
  notify("rustyex reminds you at " + at.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) + " if nobody replies.");
}

export function cancelWatch(messageId: string) {
  putWatches(removeWatch(watches.list, messageId));
}

/** A new message of someone else ends the watches that it answers. */
export function noteIncoming(m: MessageView) {
  const hit = answeredBy(watches.list, m);
  if (hit.length === 0) return;
  const ids = new Set(hit.map((w) => w.id));
  putWatches(watches.list.filter((w) => !ids.has(w.id)));
  unanswered.items = unanswered.items.filter((u) => !ids.has(u.message.id));
}

/** Shows a desktop notification through the notification plugin. A failure leaves the toast. */
async function desktopNotify(title: string, body: string) {
  if (!isTauri || muted()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("plugin:notification|notify", { options: { title, body } });
  } catch { /* the toast is enough */ }
}

async function fire(w: Watch) {
  const title = "No reply yet" + (w.roomTitle ? " in " + w.roomTitle : "");
  notify(title + ". " + w.text, { label: "Open", run: () => void jumpToMessage(w.roomId, w.id, w.threadId) });
  await desktopNotify(title, w.text);
}

let checking = false;

/** Checks the watches that are due. A reply ends the watch without a notice. A read error keeps it for the next poll. */
export async function checkWatches(now = new Date()) {
  if (checking) return;
  const due = dueWatches(watches.list, now);
  if (due.length === 0) return;
  checking = true;
  try {
    for (const w of due) {
      let list: MessageView[];
      try { list = await api.messages(w.roomId, true); } catch { continue; }
      const answered = hasReply(w, list);
      putWatches(removeWatch(watches.list, w.id));
      if (!answered) await fire(w);
    }
  } finally {
    checking = false;
  }
}

let run = 0;

/** Finds my questions without a reply in the cached messages of recent spaces. */
export async function loadUnanswered() {
  const id = ++run;
  unanswered.loading = true;
  try {
    const now = new Date();
    const rooms = app.rooms.filter((r) => r.lastActivity).sort((a, b) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "")).slice(0, MAX_ROOMS);
    const lists = await Promise.all(rooms.map(async (r) => unansweredOf({ id: r.id, title: displayTitle(r) }, await api.messages(r.id, true), now, dismissed)));
    if (id !== run) return;
    unanswered.items = lists.flat().sort((a, b) => b.message.created.localeCompare(a.message.created));
    unanswered.loaded = true;
  } catch (e) {
    if (id === run) notify("Could not load the unanswered messages. " + errText(e));
  } finally {
    if (id === run) unanswered.loading = false;
  }
}

/** Hides a message from the Unanswered list. */
export function dismissUnanswered(messageId: string) {
  dismissed.add(messageId);
  write(DISMISS_KEY, [...dismissed].slice(-500));
  unanswered.items = unanswered.items.filter((u) => u.message.id !== messageId);
}

if (typeof window !== "undefined") {
  // A popped out window shares the local storage but holds its own copy. Only the main window fires reminders.
  // Both windows reload the list when the other one changes it.
  if (!new URLSearchParams(location.search).has("popout")) {
    setInterval(() => { if (app.phase === "ready") void checkWatches(); }, POLL_MS);
    setTimeout(() => { if (app.phase === "ready") void checkWatches(); }, 5000);
  }
  window.addEventListener("storage", (e) => {
    if (e.key === WATCH_KEY) watches.list = parseWatches(e.newValue);
  });
}
