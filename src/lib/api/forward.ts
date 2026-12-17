// Commands of the forward area. The mock in ../mock/forward.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { MessageView } from "../types";

export const forwardApi = {
  /** Forwards a message with its files to a space or to a person. Set exactly one target. */
  forwardMessage: (messageId: string, targetRoomId: string | null, targetEmail: string | null, comment: string) =>
    invoke<MessageView>("forward_message", { messageId, targetRoomId, targetEmail, comment }),
};

export type ForwardApi = typeof forwardApi;
