// Types of the Mac calendar area. Mirrors the Rust types in src-tauri/src/calendar.rs. Change both together.

/** The state of the calendar permission. "unsupported" means this system has no EventKit. */
export type CalendarAccess = "notDetermined" | "granted" | "denied" | "restricted" | "unsupported";

export type MeetingProvider = "webex" | "zoom" | "teams" | "meet";

/** An event of the Mac calendar that has a join link. Times are ISO 8601 strings. */
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  calendar: string;
  provider: MeetingProvider;
  joinUrl: string;
  location: string | null;
}
