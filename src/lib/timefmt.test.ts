import { describe, expect, it } from "vitest";
import { formatClock, formatTime, regionOf, systemHour12, timePref } from "./timefmt.svelte";

const iso = new Date(2026, 11, 17, 14, 5).toISOString();

describe("system clock", () => {
  it("uses the rg region of a macOS locale", () => {
    expect(regionOf("en_US@rg=dezzzz")).toBe("DE");
    expect(systemHour12({ force24: false, force12: false, locale: "en_US@rg=dezzzz" })).toBe(false);
    expect(systemHour12({ force24: false, force12: false, locale: "en_US" })).toBe(true);
    expect(systemHour12({ force24: true, force12: false, locale: "en_US" })).toBe(false);
  });
});

describe("time format", () => {
  it("drops AM and PM in the gutter clock", () => {
    timePref.fmt = "12h";
    expect(formatClock(iso)).toMatch(/^2[:.]05$/);
    expect(formatTime(iso)).toMatch(/PM|pm/i);
  });
  it("uses 24 hours when set", () => {
    timePref.fmt = "24h";
    expect(formatClock(iso)).toMatch(/^14[:.]05$/);
    expect(formatTime(iso)).toMatch(/^14[:.]05$/);
  });
});
