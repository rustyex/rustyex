import { describe, expect, it } from "vitest";
import type { MessageView } from "../types";
import { dateInputValue, dayStartMs, firstOnOrAfter, reachesDate } from "./jumpDate";

const msg = (id: string, iso: string) => ({ id, created: iso }) as MessageView;
const list = [msg("a", "2026-03-01T10:00:00"), msg("b", "2026-03-05T09:00:00"), msg("c", "2026-03-09T18:00:00")];

describe("jump to date", () => {
  it("parses a day", () => {
    expect(dayStartMs("2026-03-05")).toBe(new Date(2026, 2, 5).getTime());
    expect(dayStartMs("")).toBeNaN();
    expect(dayStartMs("5 March")).toBeNaN();
  });
  it("finds the first message on or after the day", () => {
    expect(firstOnOrAfter(list, dayStartMs("2026-03-05"))?.id).toBe("b");
    expect(firstOnOrAfter(list, dayStartMs("2026-03-02"))?.id).toBe("b");
    expect(firstOnOrAfter(list, dayStartMs("2026-02-01"))?.id).toBe("a");
  });
  it("falls back to the newest message for a later day", () => {
    expect(firstOnOrAfter(list, dayStartMs("2026-04-01"))?.id).toBe("c");
  });
  it("returns null for no list or a bad day", () => {
    expect(firstOnOrAfter([], 0)).toBeNull();
    expect(firstOnOrAfter(list, Number.NaN)).toBeNull();
  });
  it("knows when the list reaches the day", () => {
    expect(reachesDate(list, dayStartMs("2026-03-02"))).toBe(true);
    expect(reachesDate(list, dayStartMs("2026-03-01"))).toBe(false);
    expect(reachesDate(list, dayStartMs("2026-02-20"))).toBe(false);
    expect(reachesDate([], 0)).toBe(false);
  });
  it("formats a date input value", () => {
    expect(dateInputValue(new Date(2026, 0, 7))).toBe("2026-01-07");
  });
});
