import { describe, expect, it } from "vitest";
import { DEFAULT_QUIET, isQuietAt, parseClock, quietConfigOf, quietEnd, toggleDay, type QuietConfig } from "./quietHours";

// 2026-12-14 is a Monday.
const at = (day: number, h: number, m = 0) => new Date(2026, 11, 13 + day, h, m);
const cfg = (over: Partial<QuietConfig> = {}): QuietConfig => ({ ...DEFAULT_QUIET, enabled: true, ...over });

describe("parseClock", () => {
  it("reads HH:MM", () => {
    expect(parseClock("07:30")).toBe(450);
    expect(parseClock("7:05")).toBe(425);
    expect(parseClock("00:00")).toBe(0);
  });
  it("rejects other text", () => {
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("12:60")).toBeNull();
    expect(parseClock("noon")).toBeNull();
    expect(parseClock(undefined)).toBeNull();
  });
});

describe("isQuietAt", () => {
  it("is off when disabled", () => {
    expect(isQuietAt({ ...cfg(), enabled: false }, at(1, 23))).toBe(false);
  });
  it("covers a same day range", () => {
    const c = cfg({ start: "09:00", end: "17:00", days: [1] });
    expect(isQuietAt(c, at(1, 9, 0))).toBe(true);
    expect(isQuietAt(c, at(1, 16, 59))).toBe(true);
    expect(isQuietAt(c, at(1, 17, 0))).toBe(false);
    expect(isQuietAt(c, at(2, 10))).toBe(false);
  });
  it("covers an overnight range on the day it starts", () => {
    const c = cfg({ days: [1] });
    expect(isQuietAt(c, at(1, 22, 0))).toBe(true);
    expect(isQuietAt(c, at(1, 23, 59))).toBe(true);
    expect(isQuietAt(c, at(2, 6, 59))).toBe(true);
    expect(isQuietAt(c, at(2, 7, 0))).toBe(false);
    expect(isQuietAt(c, at(1, 6, 0))).toBe(false);
    expect(isQuietAt(c, at(2, 23))).toBe(false);
  });
  it("wraps from Saturday to Sunday", () => {
    const c = cfg({ days: [6] });
    expect(isQuietAt(c, at(6, 23))).toBe(true);
    expect(isQuietAt(c, at(7, 3))).toBe(true);
    expect(isQuietAt(c, at(7, 23))).toBe(false);
  });
  it("ignores an empty range and broken times", () => {
    expect(isQuietAt(cfg({ start: "08:00", end: "08:00" }), at(1, 8))).toBe(false);
    expect(isQuietAt(cfg({ start: "x", end: "y" }), at(1, 23))).toBe(false);
  });
});

describe("quietEnd", () => {
  it("returns the end of the running range", () => {
    expect(quietEnd(cfg(), at(1, 23))).toEqual(at(2, 7));
    expect(quietEnd(cfg(), at(2, 3))).toEqual(at(2, 7));
    expect(quietEnd(cfg(), at(2, 12))).toBeNull();
  });
});

describe("quietConfigOf", () => {
  it("falls back to the defaults", () => {
    expect(quietConfigOf({})).toEqual(DEFAULT_QUIET);
    expect(quietConfigOf({ quietStart: "bad", quietDays: [1, 9, 2] })).toEqual({ ...DEFAULT_QUIET, days: [1, 2] });
  });
  it("reads set fields", () => {
    expect(quietConfigOf({ quietHoursEnabled: true, quietStart: "20:00", quietEnd: "06:00", quietDays: [5] })).toEqual({ enabled: true, days: [5], start: "20:00", end: "06:00" });
  });
});

describe("toggleDay", () => {
  it("adds and removes in order", () => {
    expect(toggleDay([1, 3], 2)).toEqual([1, 2, 3]);
    expect(toggleDay([1, 2, 3], 2)).toEqual([1, 3]);
  });
});
