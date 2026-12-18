import { tick } from "svelte";
import { api } from "../api";
import type { MessageView } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { visibleRooms } from "./sections.svelte";
import { inTimeline } from "./views.svelte";
import { openThread, closeThread } from "./threads.svelte";
import { pruneSpaceStates } from "./spaceStates.svelte";

// ---------- rooms and messages ----------

export async function refreshRooms() {
  try { app.rooms = await api.rooms(); pruneSpaceStates(app.rooms); } catch (e) { notify(errText(e)); }
}

/** Hides a direct space, or shows it again. The list refreshes after the call. */
export async function hideDirectRoom(roomId: string, hidden: boolean) {
  try {
    await api.hideDirect(roomId, hidden);
    if (hidden && app.selectedId === roomId) app.selectedId = null;
    await refreshRooms();
  } catch (e) { notify("Could not hide the conversation. " + errText(e)); }
}

/** Gives or takes the moderator role. The member list of the space updates in place. */
export async function setMemberModerator(roomId: string, membershipId: string, moderator: boolean) {
  try {
    const updated = await api.setModerator(membershipId, moderator);
    const list = app.members[roomId];
    if (list) app.members[roomId] = list.map((m) => (m.membershipId === membershipId ? { ...m, isModerator: updated.isModerator } : m));
    if (app.details[roomId] && updated.personId === app.me?.id) app.details[roomId] = { ...app.details[roomId], isModerator: updated.isModerator };
    void refreshRooms();
  } catch (e) { notify("Could not change the moderator role. " + errText(e)); }
}

/** Locks a space so that only moderators change its members, or unlocks it. */
export async function setSpaceLocked(roomId: string, locked: boolean) {
  try {
    await api.setLocked(roomId, locked);
    const room = app.rooms.find((r) => r.id === roomId);
    if (room) room.isLocked = locked;
    if (app.details[roomId]) app.details[roomId] = { ...app.details[roomId], isLocked: locked };
    await refreshRooms();
  } catch (e) { notify("Could not " + (locked ? "lock" : "unlock") + " the space. " + errText(e)); }
}

/** Turns announcement mode on or off. Only moderators can post while it is on. */
export async function setSpaceAnnouncementOnly(roomId: string, on: boolean) {
  try {
    await api.setAnnouncementOnly(roomId, on);
    const room = app.rooms.find((r) => r.id === roomId);
    if (room) room.isAnnouncementOnly = on;
    if (app.details[roomId]) app.details[roomId] = { ...app.details[roomId], isAnnouncementOnly: on };
    await refreshRooms();
  } catch (e) { notify("Could not change the announcement mode. " + errText(e)); }
}

export function mergeById(existing: MessageView[], incoming: MessageView[]): MessageView[] {
  const map = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return [...map.values()].sort((a, b) => a.created.localeCompare(b.created));
}

/** Time in ms of the last change of the selected space. An open request from a notification checks it. */
export const selection = { at: 0 };

export async function selectRoom(id: string) {
  app.view = "messaging";
  app.draftDirect = null;
  if (app.selectedId !== id) {
    selection.at = Date.now();
    app.selectedId = id;
    app.tab = "messages";
    closeThread();
  }
  const room = app.rooms.find((r) => r.id === id);
  if (room && (room.unreadCount > room.threadUnread || room.mentionCount > 0)) {
    // Unread thread replies stay unread until the thread opens.
    room.unreadCount = room.threadUnread;
    room.mentionCount = 0;
    api.markRead(id).then(() => refreshRooms()).catch((e) => notify(errText(e)));
  }
  app.loadingMessages = !app.messages[id];
  try {
    const list = await api.messages(id, app.settings.showThreadReplies);
    app.messages[id] = mergeById(app.messages[id] ?? [], list.filter(inTimeline));
  } catch (e) {
    notify(errText(e));
  } finally {
    if (app.selectedId === id) app.loadingMessages = false;
  }
  void probeOlder(id);
}

/** A short chat may be the whole history. One background request finds out, so the list does not offer older messages that do not exist. */
const SHORT_CHAT = 50;
const probed = new Set<string>();
async function probeOlder(id: string) {
  const list = app.messages[id];
  if (!list?.length || list.length >= SHORT_CHAT || app.noMore[id] || probed.has(id)) return;
  probed.add(id);
  try {
    for (let page = 0; page < 3 && !app.noMore[id] && (app.messages[id]?.length ?? 0) < SHORT_CHAT; page++) {
      if ((await loadOlderFor(id)) === 0) break;
    }
  } catch { probed.delete(id); }
}

export function selectRelative(delta: 1 | -1) {
  const list = visibleRooms();
  if (!list.length) return;
  const i = list.findIndex((r) => r.id === app.selectedId);
  const next = list[(i + delta + list.length) % list.length];
  void selectRoom(next.id);
}

/** Loads one older page. Returns the number of new messages. */
export async function loadOlderFor(id: string): Promise<number> {
  const list = app.messages[id];
  if (!list?.length) return 0;
  const older = await api.loadOlder(id, list[0].created, app.settings.showThreadReplies);
  const known = new Set(list.map((m) => m.id));
  const fresh = older.filter((m) => !known.has(m.id) && inTimeline(m));
  if (fresh.length === 0) app.noMore[id] = true;
  else app.messages[id] = mergeById(app.messages[id] ?? list, fresh);
  return fresh.length;
}

export async function loadOlder() {
  const id = app.selectedId;
  if (!id || app.loadingOlder || app.noMore[id]) return;
  app.loadingOlder = true;
  try { await loadOlderFor(id); } catch (e) { notify(errText(e)); } finally { app.loadingOlder = false; }
}

let jumpN = 0;
const MAX_JUMP_PAGES = 5;

/** Opens a room and scrolls to a message. Loads older pages, at most 5, until it finds the message. */
export async function jumpToMessage(roomId: string, messageId: string, parentId: string | null = null) {
  app.searchOpen = false;
  await selectRoom(roomId);
  const topId = parentId ?? messageId;
  const has = () => (app.messages[roomId] ?? []).find((m) => m.id === topId);
  app.loadingOlder = true;
  try {
    for (let page = 0; page < MAX_JUMP_PAGES && !has() && !app.noMore[roomId]; page++) {
      if ((await loadOlderFor(roomId)) === 0) break;
    }
  } catch (e) {
    notify(errText(e));
  } finally {
    app.loadingOlder = false;
  }
  const top = has();
  if (!top) { notify("The message is too far back. Scroll up to load more history."); return; }
  if (parentId) {
    await openThread(top);
    await tick();
  }
  app.jump = { id: messageId, n: ++jumpN };
}
