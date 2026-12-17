// Commands of the outbox area. The mock in ../mock/outbox.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { OutboxView, UploadFile } from "../types";

export const outboxApi = {
  /** Stores a message in the outbox. Without dueAt (RFC 3339) it goes out as soon as there is a network. */
  queueMessage: (roomId: string, parentId: string | null, markdown: string, files: UploadFile[] = [], dueAt: string | null = null) =>
    invoke<OutboxView>("queue_message", { roomId, parentId, markdown, files, dueAt }),
  /** Unsent messages in send order. Starts the send worker. */
  outbox: () => invoke<OutboxView[]>("outbox"),
  /** Removes an unsent message. */
  cancelOutbox: (id: string) => invoke<void>("cancel_outbox", { id }),
  /** Sends a scheduled message now, or tries a failed one again. */
  sendOutboxNow: (id: string) => invoke<void>("send_outbox_now", { id }),
};

export type OutboxApi = typeof outboxApi;
