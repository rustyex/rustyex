import { describe, expect, it } from "vitest";
import { canPrefetch, DRAG_MAX_BYTES, dragLabel, movedEnough } from "./dragOut";

describe("dragOut", () => {
  it("prefetches unknown and small files only", () => {
    expect(canPrefetch(null)).toBe(true);
    expect(canPrefetch(1024)).toBe(true);
    expect(canPrefetch(DRAG_MAX_BYTES + 1)).toBe(false);
    expect(canPrefetch(-1)).toBe(false);
  });
  it("starts a drag after the pointer moved", () => {
    expect(movedEnough({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
    expect(movedEnough({ x: 0, y: 0 }, { x: 4, y: 4 })).toBe(true);
  });
  it("shortens long names and keeps the extension", () => {
    expect(dragLabel("plan.pdf")).toBe("plan.pdf");
    const long = dragLabel("a-very-long-quarterly-report-name-final-v2.pdf");
    expect(long).toMatch(/^a-very.*…\.pdf$/);
    expect(long.length).toBeLessThanOrEqual(28);
    expect(dragLabel("  ")).toBe("file");
  });
});
