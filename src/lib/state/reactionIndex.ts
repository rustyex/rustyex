// Groups the reaction pills of a space by message. A message list reads one entry per message.
import type { ReactionSummary } from "../types";

/** The shared result for a message without reactions. It is frozen, so a caller cannot change it for every message. */
export const NO_REACTIONS: ReactionSummary[] = Object.freeze([]) as unknown as ReactionSummary[];

/** Returns a map from message id to its pills, in the order of the list. */
export function groupByMessage(list: readonly ReactionSummary[]): Map<string, ReactionSummary[]> {
  const out = new Map<string, ReactionSummary[]>();
  for (const s of list) {
    const pills = out.get(s.messageId);
    if (pills) pills.push(s);
    else out.set(s.messageId, [s]);
  }
  return out;
}
