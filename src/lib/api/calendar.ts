// Commands of the Mac calendar. The mock in ../mock/calendar.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { CalendarAccess, CalendarEvent } from "../types";

export const calendarApi = {
  /** The permission state. It never shows the system prompt. */
  calendarAccess: () => invoke<CalendarAccess>("calendar_access"),
  /** Shows the system prompt when the user has not decided yet. Returns the new state. */
  calendarRequestAccess: () => invoke<CalendarAccess>("calendar_request_access"),
  /** Events with a Webex, Zoom, Teams or Meet link. Empty without permission. */
  calendarEvents: (range: { from: string; to: string }) => invoke<CalendarEvent[]>("calendar_events", { from: range.from, to: range.to }),
};

export type CalendarApi = typeof calendarApi;
