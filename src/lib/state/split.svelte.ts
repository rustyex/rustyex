// State of the split view. The second pane shows one more space next to the selected one.
import { api } from "../api";
import { t } from "../i18n.svelte";
import { clampRatio, dragRatio, pickSplitRoom, validSplitRoom } from "../split";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { loadOlderFor, mergeById } from "./rooms.svelte";
import { visibleRooms } from "./sections.svelte";
import { updateSettings } from "./settings.svelte";
import { inTimeline } from "./views.svelte";

export const split = $state({
  /** Space of the second pane, or null when the split view is closed. */
  roomId: null as string | null,
  /** Width share of the first pane. */
  ratio: 0.5,
  loading: false,
  loadingOlder: false,
});

let hydrated = false;
let previous: string | null = null;

function persist() {
  void updateSettings({ splitRoomId: split.roomId, splitRatio: split.ratio });
}

/** Reads the saved state once, when the spaces are known. */
export function hydrateSplit() {
  if (hydrated || app.rooms.length === 0) return;
  hydrated = true;
  split.ratio = clampRatio(app.settings.splitRatio);
  const id = validSplitRoom(app.settings.splitRoomId, app.rooms, app.selectedId);
  if (id) { split.roomId = id; void loadSplitRoom(id); }
}

/** Fetches the messages of a space without selecting it. */
export async function loadSplitRoom(id: string) {
  split.loading = !app.messages[id];
  try {
    const list = await api.messages(id, app.settings.showThreadReplies);
    app.messages[id] = mergeById(app.messages[id] ?? [], list.filter(inTimeline));
    const room = app.rooms.find((r) => r.id === id);
    if (room && (room.unreadCount > room.threadUnread || room.mentionCount > 0)) {
      room.unreadCount = room.threadUnread;
      room.mentionCount = 0;
      api.markRead(id).catch(() => {});
    }
  } catch (e) {
    notify(errText(e));
  } finally {
    if (split.roomId === id) split.loading = false;
  }
}

export async function loadOlderSplit() {
  const id = split.roomId;
  if (!id || split.loadingOlder || app.noMore[id]) return;
  split.loadingOlder = true;
  try { await loadOlderFor(id); } catch (e) { notify(errText(e)); } finally { split.loadingOlder = false; }
}

/** Opens a space in the second pane. Without an id, it picks one. */
export function openSplit(id?: string | null) {
  const target = id ?? pickSplitRoom(visibleRooms(), app.selectedId, previous);
  if (!target) { notify(t("notice.split.noOther")); return; }
  if (target === app.selectedId) { notify(t("notice.split.alreadyOpen")); return; }
  if (app.view !== "messaging") app.view = "messaging";
  split.roomId = target;
  previous = target;
  persist();
  void loadSplitRoom(target);
}

export function closeSplit() {
  if (!split.roomId) return;
  split.roomId = null;
  persist();
}

export function toggleSplit() {
  if (split.roomId) closeSplit(); else openSplit();
}

export function dragSplit(delta: number, total: number) {
  split.ratio = dragRatio(split.ratio, delta, total);
  persist();
}

/** Called when the first pane changes. The second pane never shows the same space. */
export function onPrimaryChange(primaryId: string | null, oldId: string | null) {
  if (!split.roomId) return;
  if (!app.rooms.some((r) => r.id === split.roomId)) { closeSplit(); return; }
  if (split.roomId === primaryId) {
    const next = oldId && oldId !== primaryId && app.rooms.some((r) => r.id === oldId) ? oldId : pickSplitRoom(visibleRooms(), primaryId);
    if (!next) { closeSplit(); return; }
    split.roomId = next;
    previous = next;
    persist();
    void loadSplitRoom(next);
  }
}
