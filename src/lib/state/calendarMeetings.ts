// Pure helpers for the meetings of the Mac calendar.
import type { CalendarAccess, CalendarEvent, MeetingProvider, MeetingView } from "../types";

export const PROVIDER_LABEL: Record<MeetingProvider, string> = { webex: "Webex", zoom: "Zoom", teams: "Teams", meet: "Google Meet" };

/** Compares links without the scheme, the query and a closing slash. */
function linkKey(url: string): string {
  return url.toLowerCase().replace(/^https?:\/\//, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
}

/** Removes events that rustyex already lists as Webex meetings. Sorts by start. */
export function dropKnown(events: CalendarEvent[], webex: MeetingView[]): CalendarEvent[] {
  const known = new Set(webex.map((m) => linkKey(m.webLink)));
  return events.filter((e) => !known.has(linkKey(e.joinUrl))).sort((a, b) => a.start.localeCompare(b.start));
}

/** A short text for a permission state that blocks the list. Null when the list can show. */
export function accessProblem(a: CalendarAccess): string | null {
  switch (a) {
    case "denied": return "Calendar access is off for rustyex. Allow it in System Settings, Privacy and Security, Calendars.";
    case "restricted": return "This Mac does not allow calendar access for rustyex.";
    case "unsupported": return "Calendar meetings need macOS.";
    default: return null;
  }
}

/** The settings page that holds the calendar switch. Only a denied permission can be fixed there. */
export const CALENDAR_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars";
