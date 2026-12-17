// Commands of the cards area. The mock in ../mock/cards.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { CardView } from "../types";

export const cardsApi = {
  /** Cards of the newest messages of a room. `before` is an RFC 3339 time stamp for older messages. */
  messageCards: (roomId: string, before: string | null = null) => invoke<CardView[]>("message_cards", { roomId, before }),
  /** Sends the inputs of a card submit. */
  submitCard: (messageId: string, inputs: Record<string, unknown>) => invoke<void>("submit_card", { messageId, inputs }),
};

export type CardsApi = typeof cardsApi;
