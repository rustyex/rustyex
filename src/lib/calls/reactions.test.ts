import { describe, expect, it } from "vitest";
import type { Participant } from "./model";
import { MAX_FLOATING, REACTION_TTL_MS, addReaction, emojiFor, handSummary, pruneReactions, raisedCount, selfRaised, sortByHand } from "./reactions";

const p = (id: string, name: string, extra: Partial<Participant> = {}): Participant => ({
  id, name, self: false, host: false, audioMuted: false, videoMuted: false, speaking: false, ...extra,
});

describe("sortByHand", () => {
  it("puts raised hands first and sorts them by name", () => {
    const out = sortByHand([p("1", "Zed"), p("2", "Mei", { handRaised: true }), p("3", "Amy", { handRaised: true }), p("4", "Bob")]);
    expect(out.map((x) => x.id)).toEqual(["3", "2", "1", "4"]);
  });
  it("keeps the order when nobody raised a hand", () => {
    expect(sortByHand([p("1", "B"), p("2", "A")]).map((x) => x.id)).toEqual(["1", "2"]);
  });
});

describe("hand counts", () => {
  const list = [p("1", "A", { handRaised: true }), p("2", "B", { self: true, handRaised: true }), p("3", "C")];
  it("counts raised hands", () => expect(raisedCount(list)).toBe(2));
  it("finds my own hand", () => expect(selfRaised(list)).toBe(true));
  it("sees no own hand when only others raised", () => expect(selfRaised([p("1", "A", { handRaised: true })])).toBe(false));
  it("writes a summary", () => {
    expect(handSummary([p("1", "Priya", { handRaised: true })])).toBe("Priya raised a hand");
    expect(handSummary(list)).toBe("2 people raised a hand");
    expect(handSummary([p("1", "A")])).toBe("");
  });
});

describe("floating reactions", () => {
  const r = (id: number, at: number) => ({ id, type: "clap", emoji: "x", name: "A", at });
  it("drops expired reactions", () => {
    expect(pruneReactions([r(1, 0), r(2, 3000)], REACTION_TTL_MS + 10).map((x) => x.id)).toEqual([2]);
  });
  it("keeps at most the limit", () => {
    let list: ReturnType<typeof r>[] = [];
    for (let i = 0; i < MAX_FLOATING + 5; i++) list = addReaction(list, r(i, 100), 100);
    expect(list).toHaveLength(MAX_FLOATING);
    expect(list.at(-1)?.id).toBe(MAX_FLOATING + 4);
  });
  it("maps a type to an emoji", () => {
    expect(emojiFor("clap")).toBeTruthy();
    expect(emojiFor("nope")).toBeNull();
  });
});
