// Commands of the read area. The mock in ../mock/read.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export const readApi = {
  markRead: (roomId: string) => invoke<void>("mark_read", { roomId }),
  markUnread: (roomId: string) => invoke<boolean>("mark_unread", { roomId }),
  /** Stores a marker that the bridge read from Webex. Returns true when the marker moved. */
  setServerReadMarker: (roomId: string, messageId: string, seenAt: string) =>
    invoke<boolean>("set_server_read_marker", { roomId, messageId, seenAt }),
  /** Id of the oldest unread message of another person, or null. */
  firstUnread: (roomId: string) => invoke<string | null>("first_unread", { roomId }),
};

export type ReadApi = typeof readApi;
