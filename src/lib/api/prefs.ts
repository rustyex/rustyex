// Commands of the prefs area. The mock in ../mock/prefs.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { RoomPrefs } from "../types";

export const prefsApi = {
  /** Local prefs of one space, with its notification level. */
  roomPrefs: (roomId: string) => invoke<RoomPrefs>("room_prefs", { roomId }),
  /** Records that the bridge pushed the prefs of a space to Webex. */
  markRoomPrefsSynced: (roomId: string) => invoke<void>("mark_room_prefs_synced", { roomId }),
  /** Tells the desktop notifications that Do not disturb is on or off. */
  setDnd: (active: boolean) => invoke<void>("set_dnd", { active }),
};

export type PrefsApi = typeof prefsApi;
