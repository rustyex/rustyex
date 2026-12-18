import { describe, expect, it } from "vitest";
import { nextTabIndex } from "./tablistKeys";

describe("nextTabIndex", () => {
  it("moves right and wraps in a horizontal list", () => {
    expect(nextTabIndex("ArrowRight", 0, 3, false)).toBe(1);
    expect(nextTabIndex("ArrowRight", 2, 3, false)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3, false)).toBe(2);
  });
  it("moves down and up in a vertical list", () => {
    expect(nextTabIndex("ArrowDown", 1, 3, true)).toBe(2);
    expect(nextTabIndex("ArrowUp", 0, 3, true)).toBe(2);
    expect(nextTabIndex("ArrowRight", 0, 3, true)).toBeNull();
  });
  it("jumps with Home and End", () => {
    expect(nextTabIndex("Home", 2, 4, false)).toBe(0);
    expect(nextTabIndex("End", 0, 4, false)).toBe(3);
  });
  it("ignores other keys and empty lists", () => {
    expect(nextTabIndex("a", 0, 3, false)).toBeNull();
    expect(nextTabIndex("ArrowRight", 0, 0, false)).toBeNull();
  });
});
