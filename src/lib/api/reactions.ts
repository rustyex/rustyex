// Commands of the reactions area. The mock in ../mock/reactions.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { ReactionSummary, ReactionView, SeenView } from "../types";

export const reactionsApi = {
  /** Replaces the reactions of one message. The bridge calls it after it read them from Webex. */
  storeReactions: (messageId: string, reactions: ReactionView[]) => invoke<void>("store_reactions", { messageId, reactions }),
  /** Stores the read receipts of a space. */
  storeSeenBy: (roomId: string, rows: SeenView[]) => invoke<void>("store_seen_by", { roomId, rows }),
  /** Reactions of the cached messages of a space. */
  reactionsFor: (roomId: string) => invoke<ReactionSummary[]>("reactions_for", { roomId }),
  /** Who read up to which message in a space. My own row is not in the list. */
  seenByFor: (roomId: string) => invoke<SeenView[]>("seen_by_for", { roomId }),
};

export type ReactionsApi = typeof reactionsApi;
