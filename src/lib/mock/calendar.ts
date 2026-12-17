// Mock of the calendar commands for demo mode. Same shape as ../api/calendar.ts.
// ?calendar=denied makes the permission answer "denied". ?calendar=empty gives no events.
import type { CalendarApi } from "../api/calendar";
import type { CalendarAccess, CalendarEvent, MeetingProvider } from "../types";
import { delay } from "./core";

const flag = () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("calendar"));
let access: CalendarAccess = "notDetermined";

function events(): CalendarEvent[] {
  const base = new Date();
  base.setSeconds(0, 0);
  const ev = (id: string, title: string, day: number, h: number, m: number, mins: number, provider: MeetingProvider, url: string, calendar: string): CalendarEvent => {
    const s = new Date(base);
    s.setDate(s.getDate() + day);
    s.setHours(h, m, 0, 0);
    return { id, title, start: s.toISOString(), end: new Date(s.getTime() + mins * 60_000).toISOString(), calendar, provider, joinUrl: url, location: null };
  };
  return [
    ev("c1", "Customer call, Northwind", 0, 15, 0, 45, "zoom", "https://us02web.zoom.us/j/81234567890", "Work"),
    ev("c2", "Design review", 1, 10, 30, 60, "teams", "https://teams.microsoft.com/l/meetup-join/19%3ameeting_demo", "Work"),
    ev("c3", "Sprint planning", 2, 9, 0, 90, "meet", "https://meet.google.com/abc-defg-hij", "Team"),
    ev("c4", "Partner sync", 3, 14, 0, 30, "webex", "https://example.webex.com/meet/partner", "Work"),
  ];
}

export const calendarMock: CalendarApi = {
  calendarAccess: () => delay(access, 50),
  calendarRequestAccess: async () => {
    if (access === "notDetermined") access = flag() === "denied" ? "denied" : "granted";
    return delay(access, 300);
  },
  calendarEvents: async (range) => {
    if (access !== "granted" || flag() === "empty") return delay([], 100);
    return delay(events().filter((e) => e.end >= range.from && e.start <= range.to), 150);
  },
};
