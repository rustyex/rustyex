// Commands of the saved area. The mock in ../mock/saved.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { SavedItem, SavedKind } from "../types";

export const savedApi = {
  /** Saves a message. dueAt is an RFC 3339 time and is required for a reminder. roomId is the fallback for a message that is not cached. */
  saveMessage: (messageId: string, kind: SavedKind, dueAt: string | null = null, roomId: string | null = null) =>
    invoke<void>("save_message", { messageId, kind, dueAt, roomId }),
  unsaveMessage: (messageId: string, kind: SavedKind) => invoke<void>("unsave_message", { messageId, kind }),
  /** Saved items. Reminders come first by due time. */
  saved: (kind: SavedKind | null = null) => invoke<SavedItem[]>("saved", { kind }),
  /** Stores or clears the url of the flag on the Webex server. */
  setRemoteFlag: (messageId: string, remoteId: string | null) => invoke<void>("set_remote_flag", { messageId, remoteId }),
  /** Fires the reminders that are due, shows a desktop notification for each and returns them. */
  fireDueReminders: () => invoke<SavedItem[]>("fire_due_reminders"),
};

export type SavedApi = typeof savedApi;
