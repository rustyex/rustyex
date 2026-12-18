import { describe, expect, it } from "vitest";
import { reactionTip, reactorRows, toggleLabel } from "./reactors";
import type { ReactionSummary } from "../types";

const pill = (p: Partial<ReactionSummary>): ReactionSummary => ({ messageId: "m", emoji: "👍", count: 0, personIds: [], times: [], mine: false, ...p });
const people: Record<string, { name: string; avatar: string | null }> = { a: { name: "Priya", avatar: "pa.png" }, b: { name: "Jonas", avatar: null } };
const lookup = (id: string) => people[id] ?? null;

describe("reactorRows", () => {
  it("puts me first and keeps names, avatars and times", () => {
    const { rows, more } = reactorRows(pill({ count: 3, personIds: ["a", "me", "b"], times: [10, 20, 0], mine: true }), "me", lookup);
    expect(rows.map((r) => r.name)).toEqual(["You", "Priya", "Jonas"]);
    expect(rows[1]).toEqual({ id: "a", name: "Priya", avatar: "pa.png", at: 10, me: false });
    expect(rows[2].at).toBeNull();
    expect(more).toBe(0);
  });
  it("counts unnamed people and names unknown ids", () => {
    const { rows, more } = reactorRows(pill({ count: 4, personIds: ["x"] }), "me", lookup);
    expect(rows[0].name).toBe("Unknown person");
    expect(rows[0].at).toBeNull();
    expect(more).toBe(3);
  });
  it("works without times", () => {
    const s = pill({ count: 1, personIds: ["a"] });
    delete (s as Partial<ReactionSummary>).times;
    expect(reactorRows(s, "me", lookup).rows[0].at).toBeNull();
  });
});

describe("reactionTip", () => {
  it("names up to three people", () => {
    expect(reactionTip("👍", 1, ["Priya"])).toBe("Priya reacted with 👍");
    expect(reactionTip("👍", 2, ["Priya", "Jonas"])).toBe("Priya and Jonas reacted with 👍");
    expect(reactionTip("👍", 5, ["A", "B", "C", "D"])).toBe("A, B, C and 2 more reacted with 👍");
  });
  it("counts when no name is known", () => {
    expect(reactionTip("🎉", 1, [])).toBe("1 person reacted with 🎉");
    expect(reactionTip("🎉", 3, [])).toBe("3 people reacted with 🎉");
  });
});

describe("toggleLabel", () => {
  it("reads Add or Remove", () => {
    expect(toggleLabel("👍", false)).toBe("Add 👍");
    expect(toggleLabel("👍", true)).toBe("Remove 👍");
  });
});
