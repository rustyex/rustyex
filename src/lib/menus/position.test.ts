import { describe, expect, it } from "vitest";
import { menuPosition } from "./position";

const view = { width: 1280, height: 800 };

describe("menuPosition", () => {
  it("opens at the anchor when the menu fits", () => {
    expect(menuPosition({ x: 100, y: 100 }, { width: 278, height: 300 }, view)).toEqual({ x: 100, y: 100 });
  });

  it("moves a tall menu up, so its last row stays in the window", () => {
    // A German room menu with wrapped rows is taller than 32 px per row.
    const p = menuPosition({ x: 240, y: 160 }, { width: 278, height: 820 - 16 }, view);
    expect(p.y).toBe(8);
    const q = menuPosition({ x: 240, y: 500 }, { width: 278, height: 600 }, view);
    expect(q.y + 600).toBeLessThanOrEqual(view.height - 8);
  });

  it("keeps the menu inside the left and right edge", () => {
    expect(menuPosition({ x: 1270, y: 10 }, { width: 278, height: 100 }, view).x).toBe(1280 - 278 - 8);
    expect(menuPosition({ x: 100, y: 10 }, { width: 278, height: 100 }, view, "right").x).toBe(8);
  });
});
