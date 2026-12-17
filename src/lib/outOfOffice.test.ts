import { describe, expect, it } from "vitest";
import { cleanStatusText, defaultOutOfOffice, isActive, MAX_STATUS_TEXT, parseOutOfOffice, periodKey, phaseOf, replyDue, toMs, validateOutOfOffice, type OutOfOffice } from "./outOfOffice";

const cfg = (p: Partial<OutOfOffice> = {}): OutOfOffice => ({ enabled: true, start: "2026-12-20T09:00", end: "2026-12-27T18:00", message: "Back on the 28th.", autoReply: false, ...p });
const at = (s: string) => toMs(s);

describe("cleanStatusText", () => {
  it("collapses space and cuts the length", () => {
    expect(cleanStatusText("  In   a  workshop \n")).toBe("In a workshop");
    expect(cleanStatusText("x".repeat(300))).toHaveLength(MAX_STATUS_TEXT);
  });
});

describe("defaultOutOfOffice", () => {
  it("is off, starts at the next full hour and ends after the start", () => {
    const d = defaultOutOfOffice(new Date(2026, 11, 17, 14, 20));
    expect(d.enabled).toBe(false);
    expect(d.autoReply).toBe(false);
    expect(d.start).toBe("2026-12-17T15:00");
    expect(d.end).toBe("2026-12-18T18:00");
  });
});

describe("validateOutOfOffice", () => {
  it("accepts a good schedule", () => expect(validateOutOfOffice(cfg())).toBeNull());
  it("refuses an end before the start", () => expect(validateOutOfOffice(cfg({ end: "2026-12-19T09:00" }))).toMatch(/end/));
  it("refuses a bad time", () => expect(validateOutOfOffice(cfg({ start: "" }))).toMatch(/start/));
  it("needs a message for the automatic reply", () => {
    expect(validateOutOfOffice(cfg({ autoReply: true, message: "  " }))).toMatch(/message/);
    expect(validateOutOfOffice(cfg({ autoReply: true }))).toBeNull();
  });
});

describe("phaseOf", () => {
  it("follows the clock", () => {
    expect(phaseOf(cfg(), at("2026-12-19T12:00"))).toBe("scheduled");
    expect(phaseOf(cfg(), at("2026-12-20T09:00"))).toBe("active");
    expect(phaseOf(cfg(), at("2026-12-27T17:59"))).toBe("active");
    expect(phaseOf(cfg(), at("2026-12-27T18:00"))).toBe("ended");
  });
  it("is off when disabled or invalid", () => {
    expect(phaseOf(cfg({ enabled: false }), at("2026-12-21T12:00"))).toBe("off");
    expect(phaseOf(cfg({ end: "2026-12-19T09:00" }), at("2026-12-21T12:00"))).toBe("off");
    expect(isActive(cfg({ enabled: false }), at("2026-12-21T12:00"))).toBe(false);
  });
});

describe("replyDue", () => {
  const now = at("2026-12-21T12:00");
  it("needs the switch, the message and an active run", () => {
    expect(replyDue(cfg(), now, {}, "p")).toBe(false);
    expect(replyDue(cfg({ autoReply: true }), now, {}, "p")).toBe(true);
    expect(replyDue(cfg({ autoReply: true, message: " " }), now, {}, "p")).toBe(false);
    expect(replyDue(cfg({ autoReply: true }), at("2026-12-19T12:00"), {}, "p")).toBe(false);
  });
  it("answers each person once", () => {
    expect(replyDue(cfg({ autoReply: true }), now, { p: true }, "p")).toBe(false);
    expect(replyDue(cfg({ autoReply: true }), now, { p: true }, "q")).toBe(true);
  });
  it("has a key per run", () => expect(periodKey(cfg())).toBe("2026-12-20T09:00|2026-12-27T18:00"));
});

describe("parseOutOfOffice", () => {
  const now = new Date(2026, 11, 17, 14, 20);
  it("round trips", () => expect(parseOutOfOffice(JSON.stringify(cfg({ autoReply: true })), now)).toEqual(cfg({ autoReply: true })));
  it("falls back to the default", () => {
    expect(parseOutOfOffice(null, now)).toEqual(defaultOutOfOffice(now));
    expect(parseOutOfOffice("{", now)).toEqual(defaultOutOfOffice(now));
    const p = parseOutOfOffice(JSON.stringify({ enabled: "yes", start: "soon", end: 5, message: 3, autoReply: 1 }), now);
    expect(p).toEqual({ ...defaultOutOfOffice(now), message: "" });
  });
});
