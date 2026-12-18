import { describe, expect, it } from "vitest";
import { addWatch, answeredBy, dueWatches, hasReply, looksLikeQuestion, makeWatch, MAX_WATCHES, noReplyPresets, parseWatches, removeWatch, unansweredOf, type MsgLike } from "./noReply";

const msg = (id: string, created: string, isMine: boolean, text = "hello", parentId: string | null = null): MsgLike => ({ id, parentId, isMine, created, text });
const T = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 10, h, m)).toISOString();

describe("hasReply", () => {
  it("sees a later message of someone else in the space", () => {
    const list = [msg("a", T(9), true), msg("b", T(10), false)];
    expect(hasReply({ id: "a", threadId: null, sentAt: T(9) }, list)).toBe(true);
  });
  it("ignores my own and earlier messages", () => {
    const list = [msg("z", T(8), false), msg("a", T(9), true), msg("c", T(10), true)];
    expect(hasReply({ id: "a", threadId: null, sentAt: T(9) }, list)).toBe(false);
  });
  it("only counts the same thread for a thread message", () => {
    const list = [msg("t", T(8), false), msg("a", T(9), true, "q", "t"), msg("x", T(10), false, "other", "u"), msg("y", T(10, 5), false, "top")];
    expect(hasReply({ id: "a", threadId: "t", sentAt: T(9) }, list)).toBe(false);
    expect(hasReply({ id: "a", threadId: "t", sentAt: T(9) }, [...list, msg("r", T(11), false, "re", "t")])).toBe(true);
  });
});

describe("watches", () => {
  const m = { id: "a", roomId: "r", parentId: null, text: "Is it ready?", created: T(9) };
  it("makes, adds, replaces and removes", () => {
    const w = makeWatch(m, "Space", new Date(T(12)));
    let list = addWatch([], w);
    list = addWatch(list, { ...w, dueAt: T(13) });
    expect(list).toHaveLength(1);
    expect(list[0].dueAt).toBe(T(13));
    expect(removeWatch(list, "a")).toEqual([]);
  });
  it("keeps at most the limit", () => {
    let list = [] as ReturnType<typeof addWatch>;
    for (let i = 0; i < MAX_WATCHES + 5; i++) list = addWatch(list, makeWatch({ ...m, id: "m" + i }, "S", new Date(T(12))));
    expect(list).toHaveLength(MAX_WATCHES);
    expect(list[list.length - 1].id).toBe("m" + (MAX_WATCHES + 4));
  });
  it("finds due watches", () => {
    const w1 = makeWatch(m, "S", new Date(T(10)));
    const w2 = makeWatch({ ...m, id: "b" }, "S", new Date(T(15)));
    expect(dueWatches([w1, w2], new Date(T(11))).map((w) => w.id)).toEqual(["a"]);
  });
  it("is answered by a later message of someone else in the same place", () => {
    const w = makeWatch(m, "S", new Date(T(12)));
    expect(answeredBy([w], { roomId: "r", parentId: null, isMine: false, created: T(10) })).toHaveLength(1);
    expect(answeredBy([w], { roomId: "r", parentId: null, isMine: true, created: T(10) })).toHaveLength(0);
    expect(answeredBy([w], { roomId: "other", parentId: null, isMine: false, created: T(10) })).toHaveLength(0);
    expect(answeredBy([w], { roomId: "r", parentId: null, isMine: false, created: T(8) })).toHaveLength(0);
    const tw = makeWatch({ ...m, parentId: "t" }, "S", new Date(T(12)));
    expect(answeredBy([tw], { roomId: "r", parentId: null, isMine: false, created: T(10) })).toHaveLength(0);
    expect(answeredBy([tw], { roomId: "r", parentId: "t", isMine: false, created: T(10) })).toHaveLength(1);
  });
  it("offers four presets in the future", () => {
    const now = new Date(2026, 5, 1, 10, 0);
    const p = noReplyPresets(now);
    expect(p).toHaveLength(4);
    expect(p.every((x) => x.at.getTime() > now.getTime())).toBe(true);
  });
  it("parses stored data", () => {
    expect(parseWatches(null)).toEqual([]);
    expect(parseWatches("{")).toEqual([]);
    const w = makeWatch(m, "S", new Date(T(12)));
    expect(parseWatches(JSON.stringify([w, { id: 1 }]))).toEqual([w]);
  });
});

describe("questions", () => {
  it("finds a question mark in plain text", () => {
    expect(looksLikeQuestion("Can you check?")).toBe(true);
    expect(looksLikeQuestion("Done.")).toBe(false);
  });
  it("skips code, links and quotes", () => {
    expect(looksLikeQuestion("see https://x.test/a?b=1")).toBe(false);
    expect(looksLikeQuestion("run `a ? b : c`")).toBe(false);
    expect(looksLikeQuestion("> was that so?\nOk")).toBe(false);
    expect(looksLikeQuestion("```\nx?\n```")).toBe(false);
  });
});

describe("unansweredOf", () => {
  const room = { id: "r", title: "Space" };
  const now = new Date(T(12));
  it("lists my old questions without a reply, newest first", () => {
    const list = [msg("a", T(8), true, "First?"), msg("b", T(9), true, "Second?"), msg("c", T(7), true, "Statement.")];
    expect(unansweredOf(room, list, now).map((u) => u.message.id)).toEqual(["b", "a"]);
  });
  it("drops answered, too new, too old and dismissed questions", () => {
    const list = [msg("a", T(8), true, "A?"), msg("r", T(9), false, "answer"), msg("b", T(11, 55), true, "B?"), msg("old", "2026-11-01T10:00:00.000Z", true, "Old?"), msg("d", T(10), true, "D?")];
    expect(unansweredOf(room, list, now).map((u) => u.message.id)).toEqual(["d"]);
    expect(unansweredOf(room, list, now, new Set(["d"]))).toEqual([]);
  });
});
