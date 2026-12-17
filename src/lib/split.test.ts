import { describe, expect, it } from "vitest";
import { clampRatio, dragRatio, pickSplitRoom, validSplitRoom } from "./split";

const rooms = [{ id: "a" }, { id: "b" }, { id: "c", hidden: true }];

describe("clampRatio", () => {
  it("keeps values in range", () => {
    expect(clampRatio(0.1)).toBe(0.25);
    expect(clampRatio(0.9)).toBe(0.75);
    expect(clampRatio(0.4)).toBe(0.4);
  });
  it("falls back to the default", () => {
    expect(clampRatio(undefined)).toBe(0.5);
    expect(clampRatio(NaN)).toBe(0.5);
    expect(clampRatio("0.3")).toBe(0.5);
  });
});

describe("dragRatio", () => {
  it("converts pixels to a share", () => {
    expect(dragRatio(0.5, 100, 1000)).toBe(0.6);
    expect(dragRatio(0.5, -100, 1000)).toBe(0.4);
  });
  it("clamps and ignores an empty container", () => {
    expect(dragRatio(0.7, 500, 1000)).toBe(0.75);
    expect(dragRatio(0.5, 10, 0)).toBe(0.5);
  });
});

describe("validSplitRoom", () => {
  it("accepts a known other space", () => expect(validSplitRoom("b", rooms, "a")).toBe("b"));
  it("rejects the first pane, unknown and empty ids", () => {
    expect(validSplitRoom("a", rooms, "a")).toBeNull();
    expect(validSplitRoom("x", rooms, "a")).toBeNull();
    expect(validSplitRoom(null, rooms, "a")).toBeNull();
  });
});

describe("pickSplitRoom", () => {
  it("prefers the previous space", () => expect(pickSplitRoom(rooms, "a", "b")).toBe("b"));
  it("skips the first pane and hidden spaces", () => {
    expect(pickSplitRoom(rooms, "a")).toBe("b");
    expect(pickSplitRoom(rooms, "b", "b")).toBe("a");
  });
  it("returns null without another space", () => expect(pickSplitRoom([{ id: "a" }], "a")).toBeNull());
});
