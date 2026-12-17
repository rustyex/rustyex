import { describe, expect, it } from "vitest";
import { back, canBack, canForward, emptyHistory, forward, MAX_HISTORY, prune, visit } from "./navHistory";

const room = (id: string) => ({ view: "messaging", roomId: id });

describe("navHistory", () => {
  it("starts empty", () => {
    const h = emptyHistory();
    expect(canBack(h)).toBe(false);
    expect(canForward(h)).toBe(false);
    expect(back(h)).toBeNull();
    expect(forward(h)).toBeNull();
  });

  it("steps back and forward", () => {
    const h = emptyHistory();
    visit(h, room("a"));
    visit(h, room("b"));
    visit(h, { view: "meetings", roomId: null });
    expect(back(h)).toEqual(room("b"));
    expect(back(h)).toEqual(room("a"));
    expect(back(h)).toBeNull();
    expect(forward(h)).toEqual(room("b"));
    expect(canForward(h)).toBe(true);
  });

  it("ignores a repeat of the current entry", () => {
    const h = emptyHistory();
    visit(h, room("a"));
    visit(h, room("a"));
    expect(h.entries).toHaveLength(1);
  });

  it("drops the forward entries on a new visit", () => {
    const h = emptyHistory();
    visit(h, room("a"));
    visit(h, room("b"));
    back(h);
    visit(h, room("c"));
    expect(canForward(h)).toBe(false);
    expect(back(h)).toEqual(room("a"));
  });

  it("limits the length", () => {
    const h = emptyHistory();
    for (let i = 0; i < MAX_HISTORY + 20; i++) visit(h, room("r" + i));
    expect(h.entries).toHaveLength(MAX_HISTORY);
    expect(h.entries[h.index]).toEqual(room("r" + (MAX_HISTORY + 19)));
  });

  it("prunes spaces that are gone", () => {
    const h = emptyHistory();
    visit(h, room("a"));
    visit(h, room("b"));
    visit(h, room("a"));
    visit(h, room("c"));
    prune(h, (id) => id !== "b");
    expect(h.entries.map((e) => e.roomId)).toEqual(["a", "c"]);
    expect(h.entries[h.index]).toEqual(room("c"));
  });
});
