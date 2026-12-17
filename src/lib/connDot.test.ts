import { describe, expect, it } from "vitest";
import { showConnDot } from "./connDot";

describe("showConnDot", () => {
  it("hides the dot during the first 8 seconds", () => {
    expect(showConnDot("connecting", 0, 0, 7999)).toBe(false);
    expect(showConnDot("offline", 0, 0, 7999)).toBe(false);
  });
  it("shows offline after the grace time", () => {
    expect(showConnDot("offline", 100_000, 0, 100_001)).toBe(true);
  });
  it("shows connecting only after it lasted 8 seconds", () => {
    expect(showConnDot("connecting", 0, 0, 8000)).toBe(true);
    expect(showConnDot("connecting", 20_000, 0, 24_000)).toBe(false);
    expect(showConnDot("connecting", 20_000, 0, 28_000)).toBe(true);
  });
  it("never shows when online", () => {
    expect(showConnDot("online", 0, 0, 60_000)).toBe(false);
  });
});
