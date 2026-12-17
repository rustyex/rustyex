// Types of the outbox area. Mirrors OutboxView in crates/rustyex-core/src/store/outbox.rs. Change both together.

/** "queued" goes out as soon as possible. "scheduled" waits for dueAt. "sending" is in flight. "failed" waits for Retry. */
export type OutboxState = "queued" | "scheduled" | "sending" | "failed";

export interface OutboxFileView { fileName: string; mimeType: string }

/** A message that is not sent yet. */
export interface OutboxView {
  id: string;
  roomId: string;
  parentId: string | null;
  markdown: string;
  files: OutboxFileView[];
  /** RFC 3339 time. Set for scheduled messages. */
  dueAt: string | null;
  state: OutboxState;
  error: string | null;
  /** The due time passed while rustyex was closed or offline. */
  late: boolean;
  created: string;
}
