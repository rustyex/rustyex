// Commands of the messages area. The mock in ../mock/messages.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { MessageView, ThreadView, UploadFile } from "../types";

export const messagesApi = {
  messages: (roomId: string, withReplies: boolean = false) => invoke<MessageView[]>("messages", { roomId, withReplies }),
  loadOlder: (roomId: string, before: string | null, withReplies: boolean = false) =>
    invoke<MessageView[]>("load_older", { roomId, before, withReplies }),
  thread: (parentId: string) => invoke<MessageView[]>("thread", { parentId }),
  /** Threads with replies in all rooms. Unread threads first, then the newest activity. */
  threads: () => invoke<ThreadView[]>("threads"),
  /** Marks the replies of one thread as read. */
  markThreadRead: (parentId: string) => invoke<void>("mark_thread_read", { parentId }),
  sendMessage: (roomId: string, markdown: string, parentId: string | null = null) =>
    invoke<MessageView>("send_message", { roomId, parentId, markdown }),
  /** Sends one message with one file. markdown can be empty. */
  sendFile: (roomId: string, file: UploadFile, markdown: string = "", parentId: string | null = null) =>
    invoke<MessageView>("send_file", { roomId, parentId, markdown, file }),
  editMessage: (messageId: string, roomId: string, markdown: string) =>
    invoke<MessageView>("edit_message", { messageId, roomId, markdown }),
  deleteMessage: (messageId: string) => invoke<void>("delete_message", { messageId }),
};

export type MessagesApi = typeof messagesApi;
