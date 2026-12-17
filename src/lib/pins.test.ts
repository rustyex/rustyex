import { describe, expect, it } from "vitest";
import { addPin, isPinned, makePin, MAX_PINS, parsePins, removePin } from "./pins";

const msg = (id: string, text = "hello") => ({ id, roomId: "r1", parentId: null, authorName: "Ana", text, created: "2026-01-01T10:00:00Z" });
const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 12, n));

describe("pins", () => {
  it("makes a pin with a clipped text", () => {
    const p = makePin(msg("a", "x".repeat(900)), at(0));
    expect(p.text.length).toBe(600);
    expect(p.pinnedAt).toBe(at(0).toISOString());
  });
  it("adds new pins on top and moves a repeated pin up", () => {
    let l = addPin([], makePin(msg("a"), at(1)));
    l = addPin(l, makePin(msg("b"), at(2)));
    l = addPin(l, makePin(msg("a"), at(3)));
    expect(l.map((p) => p.id)).toEqual(["a", "b"]);
  });
  it("keeps at most MAX_PINS", () => {
    let l: ReturnType<typeof addPin> = [];
    for (let i = 0; i < MAX_PINS + 5; i++) l = addPin(l, makePin(msg("m" + i), at(0)));
    expect(l).toHaveLength(MAX_PINS);
    expect(l[0].id).toBe("m" + (MAX_PINS + 4));
  });
  it("removes and finds pins", () => {
    const l = addPin([], makePin(msg("a"), at(0)));
    expect(isPinned(l, "a")).toBe(true);
    expect(removePin(l, "a")).toEqual([]);
    expect(isPinned(removePin(l, "a"), "a")).toBe(false);
  });
  it("reads stored data and ignores junk", () => {
    expect(parsePins(null)).toEqual({});
    expect(parsePins("nope")).toEqual({});
    expect(parsePins("[1]")).toEqual({});
    const good = makePin(msg("a"), at(0));
    const out = parsePins(JSON.stringify({ r1: [good, { id: 3 }], r2: "x" }));
    expect(out).toEqual({ r1: [good] });
  });
});
