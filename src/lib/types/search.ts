// Types of the search area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
import type { MessageView } from "./messages";

export interface SearchHit { message: MessageView; roomTitle: string; snippet: string }

/** Filters of a message search. The query text can also carry them as tokens such as `from:anna`. */
export interface SearchFilters {
  /** Part of an author name or email. "me" means myself. */
  from: string | null;
  roomId: string | null;
  /** Part of a space title. */
  room: string | null;
  /** Day (YYYY-MM-DD). Messages from the start of that day on. */
  after: string | null;
  /** Day (YYYY-MM-DD). Messages before the start of that day. */
  before: string | null;
  hasFile: boolean;
  mentionsMe: boolean;
}

/** A file in a message. The name is empty until the worker has looked it up. */
export interface FileHit {
  url: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  roomId: string;
  roomTitle: string;
  messageId: string;
  created: string;
}

export interface IndexStatus {
  messages: number;
  oldest: string | null;
  roomsTotal: number;
  roomsDone: number;
  filesTotal: number;
  filesNamed: number;
  /** The backfill switch. */
  enabled: boolean;
  /** The backfill worker runs. */
  running: boolean;
}
