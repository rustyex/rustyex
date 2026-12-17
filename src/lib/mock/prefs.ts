// Mock of the prefs commands for demo mode. Same shape as ../api/prefs.ts.
import type { PrefsApi } from "../api/prefs";
import { rooms } from "./core";

export const prefsMock: PrefsApi = {
  // The mock of set_room_prefs copies the whole object onto the room, so the level is on the room.
  roomPrefs: async (roomId) => {
    const r = rooms.find((x) => x.id === roomId);
    return { pinned: r?.pinned ?? false, muted: r?.muted ?? false, folder: r?.folder ?? null, notify: r?.notify ?? "all" };
  },
  markRoomPrefsSynced: async () => {},
  setDnd: async () => {},
};
