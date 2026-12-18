// Notification levels per space (S15). The room list carries the stored level. This state holds changes
// that are newer than the list. A change goes to Webex through the bridge when it is on.
import type { NotifyLevel } from "../types";
import { api, isTauri } from "../api";
import { getSdk } from "../bridge/sdk";
import { pushNotifyLevel } from "../bridge/prefs";
import { reportFail } from "../bridge/status";
import { errText } from "../util";
import { app, notify } from "./core.svelte";

export const notifyLevels = $state<Record<string, NotifyLevel>>({});

/** The level of a space. "all" until the level loaded. */
export function notifyLevelOf(roomId: string): NotifyLevel {
  return notifyLevels[roomId] ?? app.rooms.find((r) => r.id === roomId)?.notify ?? "all";
}

/** The level of a space that the caller already has. A loop over all spaces uses this, so it does not search the list for each one. */
export function notifyLevelOfRoom(room: { id: string; notify?: NotifyLevel | null }): NotifyLevel {
  return notifyLevels[room.id] ?? room.notify ?? "all";
}

export async function loadNotifyLevel(roomId: string) {
  try {
    const p = await api.roomPrefs(roomId);
    notifyLevels[roomId] = p.notify ?? "all";
  } catch {
    // Keep the local value.
  }
}

/** Pushes the level to Webex. The core marks the prefs as synced when this worked. */
async function pushToWebex(roomId: string, level: NotifyLevel) {
  if (!isTauri || app.settings.bridge === false || !app.me) return;
  let sdk: unknown;
  try {
    sdk = await getSdk(await api.accessToken());
  } catch (e) {
    // The level stays local. The core keeps the prefs marked as not synced.
    reportFail("notifyLevels", "The SDK did not start", e);
    return;
  }
  try {
    if (await pushNotifyLevel(sdk, roomId, level)) await api.markRoomPrefsSynced(roomId);
  } catch {
    // The core keeps the prefs marked as not synced.
  }
}

/** Sets the level of a space through set_room_prefs. Rolls back on an error. */
export async function setNotifyLevel(roomId: string, level: NotifyLevel) {
  const room = app.rooms.find((r) => r.id === roomId);
  if (!room) return;
  const before = notifyLevelOf(roomId);
  notifyLevels[roomId] = level;
  try {
    await api.setRoomPrefs(roomId, { pinned: room.pinned, muted: room.muted, folder: room.folder, notify: level });
    room.notify = level;
  } catch (e) {
    notifyLevels[roomId] = before;
    notify(errText(e));
    return;
  }
  void pushToWebex(roomId, level);
}
