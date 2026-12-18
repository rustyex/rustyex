import { describe, expect, it } from "vitest";
import { fetchReactions, fetchSeenBy, parseReactionSummary, restIdToUuid, sendReaction, toggleList, uuidToPersonId } from "./reactions";

describe("reaction toggle", () => {
  it("adds my reaction and removes it on the second click", () => {
    const a = toggleList([], "👍", "me", 5);
    expect(a).toEqual([{ emoji: "👍", personId: "me", created: 5 }]);
    expect(toggleList(a, "👍", "me", 6)).toEqual([]);
  });
  it("keeps the reactions of other people", () => {
    const list = [{ emoji: "👍", personId: "bob", created: 1 }];
    expect(toggleList(list, "👍", "me", 2)).toHaveLength(2);
    expect(toggleList(toggleList(list, "👍", "me", 2), "👍", "me", 3)).toEqual(list);
  });
});

describe("reaction parsing", () => {
  it("maps totals and my own reactions", () => {
    const children = [
      { type: "reactionSummary", reactions: { thumbsup: { count: 3 }, heart: 1 } },
      { type: "reactionSelfSummary", reactions: { thumbsup: { id: "act-1", count: 1 } } },
    ];
    const list = parseReactionSummary(children, "me", 10);
    expect(list.filter((r) => r.emoji === "👍")).toHaveLength(3);
    expect(list.some((r) => r.emoji === "👍" && r.personId === "me")).toBe(true);
    expect(list.filter((r) => r.emoji === "❤️")).toHaveLength(1);
    expect(list.find((r) => r.emoji === "❤️")?.personId.startsWith("unknown:")).toBe(true);
  });
  it("returns an empty list for no data", () => {
    expect(parseReactionSummary([], "me", 1)).toEqual([]);
  });
});

describe("ids", () => {
  it("decodes a REST id", () => {
    const rest = btoa("ciscospark://us/MESSAGE/0a1b2c3d-0000-1111-2222-333344445555");
    expect(restIdToUuid(rest)).toBe("0a1b2c3d-0000-1111-2222-333344445555");
    expect(restIdToUuid("0a1b2c3d-0000-1111-2222-333344445555")).toBe("0a1b2c3d-0000-1111-2222-333344445555");
  });
});

function sdkWith(over: Record<string, unknown> = {}): any {
  return {
    internal: {
      services: { get: async () => "https://conv" },
      conversation: {
        get: async () => ({ id: "c1", url: "https://conv/conversations/c1" }),
        getConvoUrl: () => "https://conv/conversations/c1",
        getReactionSummaryByParentId: async () => [{ type: "reactionSummary", reactions: { smiley: 2 } }],
        addReaction: async () => ({ id: "act-9" }),
        deleteReaction: async () => ({}),
        ...over,
      },
    },
    memberships: {
      listWithReadStatus: async () => ({ items: [{ personId: "bob", lastSeenId: "m2", lastSeenDate: "2026-01-01T00:00:00.000Z" }, { personId: "me", lastSeenId: "m3" }] }),
    },
  };
}

describe("SDK calls", () => {
  it("reads reactions", async () => {
    expect(await fetchReactions(sdkWith(), "room-a", "m1", "me", 1)).toHaveLength(2);
  });
  it("returns null or false when the SDK throws", async () => {
    const bad = sdkWith({ getReactionSummaryByParentId: async () => { throw new Error("x"); }, addReaction: async () => { throw new Error("x"); } });
    expect(await fetchReactions(bad, "room-b", "m1", "me")).toBeNull();
    expect(await sendReaction(bad, "room-b", "m1", "👍", true, "me")).toBe(false);
  });
  it("rejects an emoji that Webex does not know", async () => {
    expect(await sendReaction(sdkWith(), "room-c", "m1", "🦄", true, "me")).toBe(false);
  });
  it("removes a reaction that it added", async () => {
    const calls: unknown[][] = [];
    const sdk = sdkWith({ deleteReaction: async (...a: unknown[]) => { calls.push(a); return {}; } });
    expect(await sendReaction(sdk, "room-d", "m1", "👍", true, "me")).toBe(true);
    expect(await sendReaction(sdk, "room-d", "m1", "👍", false, "me")).toBe(true);
    expect(calls[0][1]).toBe("act-9");
  });
  it("reads receipts without my own row", async () => {
    const rows = await fetchSeenBy(sdkWith(), "r1", "me");
    expect(rows).toEqual([{ personId: "bob", lastSeenId: "m2", lastSeenAt: Date.parse("2026-01-01T00:00:00.000Z") }]);
  });
});

describe("parseNamedReactions", () => {
  it("names each person of a Webex reaction summary", () => {
    const me = uuidToPersonId("79b69312-bf74-458e-97c3-b854dd79bde0");
    const children = [{ type: "reactionSummary", activity: { object: { objectType: "reaction2Summary", reactions: [
      { displayName: "thumbsup", count: 2, users: [{ id: "79b69312-bf74-458e-97c3-b854dd79bde0", published: "2026-05-06T12:25:17.233Z" }, { id: "aaaa1111-0000-0000-0000-000000000000", published: "2026-05-06T12:26:00.000Z" }] },
      { displayName: "heart", count: 1, users: [{ id: "aaaa1111-0000-0000-0000-000000000000" }] },
    ] } } }];
    const out = parseReactionSummary(children, me, 0);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual({ emoji: "👍", personId: me, created: Date.parse("2026-05-06T12:25:17.233Z") });
    expect(out[1].personId).toBe(uuidToPersonId("aaaa1111-0000-0000-0000-000000000000"));
    expect(out[2].emoji).toBe("❤️");
  });
  it("builds the REST person id", () => {
    expect(atob(uuidToPersonId("abc"))).toBe("ciscospark://us/PEOPLE/abc");
  });
});
