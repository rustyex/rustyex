// Types of the saved area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
// The Rust struct SavedView is in crates/rustyex-core/src/store/saved.rs.

/** "flag" syncs with Webex when the bridge is on. "reminder" and "later" stay on this computer. */
export type SavedKind = "flag" | "reminder" | "later";

/** One saved message with the data of the message. */
export interface SavedItem {
  messageId: string;
  roomId: string;
  /** Set when the message is a thread reply. */
  parentId: string | null;
  kind: SavedKind;
  /** RFC 3339 time. Only reminders have one. */
  dueAt: string | null;
  created: string;
  /** Url of the flag on the Webex server, once the bridge synced it. */
  remoteId: string | null;
  roomTitle: string | null;
  authorName: string | null;
  /** One line of plain text. Empty when the message is deleted. */
  text: string;
  /** The message is not in the cache any more. */
  deleted: boolean;
  /** A reminder that has fired. */
  due: boolean;
  /** A reminder that fired after the app was closed at its time. */
  missed: boolean;
}
