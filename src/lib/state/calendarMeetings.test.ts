import { describe, expect, it } from "vitest";
import { accessProblem, dropKnown } from "./calendarMeetings";
import type { CalendarEvent, MeetingView } from "../types";

const ev = (id: string, start: string, joinUrl: string): CalendarEvent => ({ id, title: id, start, end: start, calendar: "Work", provider: "webex", joinUrl, location: null });
const mt = (webLink: string): MeetingView => ({ id: "m", title: "m", start: "", end: "", webLink, hostDisplayName: null, meetingNumber: null, roomId: null });

describe("dropKnown", () => {
  it("removes events that are Webex meetings of the account", () => {
    const list = [ev("a", "2026-01-02T10:00:00Z", "https://acme.webex.com/meet/x?pwd=1"), ev("b", "2026-01-01T10:00:00Z", "https://zoom.us/j/1")];
    const out = dropKnown(list, [mt("https://ACME.webex.com/meet/x/")]);
    expect(out.map((e) => e.id)).toEqual(["b"]);
  });
  it("sorts by start", () => {
    const out = dropKnown([ev("late", "2026-01-02T10:00:00Z", "https://zoom.us/j/2"), ev("early", "2026-01-01T10:00:00Z", "https://zoom.us/j/1")], []);
    expect(out.map((e) => e.id)).toEqual(["early", "late"]);
  });
});

describe("accessProblem", () => {
  it("names a blocking state", () => {
    expect(accessProblem("denied")).toContain("System Settings");
    expect(accessProblem("restricted")).toBeTruthy();
    expect(accessProblem("unsupported")).toBeTruthy();
  });
  it("is null when the list can show or the user has not decided", () => {
    expect(accessProblem("granted")).toBeNull();
    expect(accessProblem("notDetermined")).toBeNull();
  });
});
