// State of the meetings from the Mac calendar. The user agrees once. Then rustyex reads the calendar.
import { api, isTauri } from "../api";
import { t } from "../i18n.svelte";
import type { CalendarAccess, CalendarEvent } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { CALENDAR_SETTINGS_URL, dropKnown } from "./calendarMeetings";

const KEY = "rustyex.calendarMeetings";
const DAYS = 7;

function readFlag(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export const cal = $state<{ enabled: boolean; access: CalendarAccess; events: CalendarEvent[]; loading: boolean }>({
  enabled: readFlag(),
  access: "notDetermined",
  events: [],
  loading: false,
});

/** Events without the Webex meetings that the list already shows. */
export const calendarEvents = () => dropKnown(cal.events, app.meetings);

/** Reads the permission and the events. Shows no system prompt. */
export async function refreshCalendar() {
  if (!cal.enabled) return;
  cal.loading = true;
  try {
    cal.access = await api.calendarAccess();
    if (cal.access === "granted") {
      const from = new Date(Date.now() - 3_600_000);
      const to = new Date(Date.now() + DAYS * 86_400_000);
      cal.events = await api.calendarEvents({ from: from.toISOString(), to: to.toISOString() });
    } else {
      cal.events = [];
    }
  } catch (e) {
    notify(t("notice.calendar.readFail", { error: errText(e) }));
  } finally {
    cal.loading = false;
  }
}

/** The user agrees. This shows the system prompt when needed. */
export async function enableCalendar() {
  cal.enabled = true;
  try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ }
  cal.loading = true;
  try {
    cal.access = await api.calendarRequestAccess();
  } catch (e) {
    notify(t("notice.calendar.accessFail", { error: errText(e) }));
  }
  cal.loading = false;
  await refreshCalendar();
}

export function disableCalendar() {
  cal.enabled = false;
  cal.events = [];
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Opens the calendar page of System Settings. */
export async function openCalendarSettings() {
  if (!isTauri) { notify(t("notice.calendar.openSystem")); return; }
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(CALENDAR_SETTINGS_URL);
  } catch (e) {
    notify(errText(e));
  }
}
