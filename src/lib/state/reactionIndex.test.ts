import { describe, expect, it } from "vitest";
import { groupByMessage, NO_REACTIONS } from "./reactionIndex";
import type { ReactionSummary } from "../types";

const pill = (messageId: string, emoji: string): ReactionSummary => ({ messageId, emoji, count: 1, personIds: [], times: [], mine: false });

describe("groupByMessage", () => {
  it("groups pills by message and keeps their order", () => {
    const idx = groupByMessage([pill("a", "👍"), pill("b", "🎉"), pill("a", "❤️")]);
    expect(idx.get("a")?.map((p) => p.emoji)).toEqual(["👍", "❤️"]);
    expect(idx.get("b")?.map((p) => p.emoji)).toEqual(["🎉"]);
    expect(idx.get("c")).toBeUndefined();
  });

  it("handles an empty list", () => {
    expect(groupByMessage([]).size).toBe(0);
    expect(NO_REACTIONS).toEqual([]);
    expect(Object.isFrozen(NO_REACTIONS)).toBe(true);
    expect(() => (NO_REACTIONS as unknown as unknown[]).push(1)).toThrow();
  });

  it("groups a large list", () => {
    const list = Array.from({ length: 20_000 }, (_, i) => pill("m" + (i % 5000), i % 2 ? "👍" : "🎉"));
    const idx = groupByMessage(list);
    expect(idx.size).toBe(5000);
    expect(idx.get("m42")).toHaveLength(4);
  });
});
