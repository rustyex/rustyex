// State and actions of the Meetings view. Schedule, edit, cancel, week calendar and join reminders.
import { api } from "../api";
import { t, formatDateWith } from "../i18n.svelte";
import type { MeetingScope, MeetingView, NewMeeting } from "../types";
import { errText, formatTime } from "../util";
import { joinMeetingLink } from "../calls/entry";
import { app, notify } from "./core.svelte";
import { loadMembers, selectRoom } from "../state.svelte";
import type { RoomView } from "../types";
import { copyText } from "./clipboard.svelte";
import { loadMeetings } from "./views.svelte";
import { muted } from "./quiet.svelte";
import { matchPeople, type MeetingHint } from "../llm/meetingLogic";

export interface MeetingsUi {
  mode: "list" | "week";
  /** Start of the shown week as a local Monday at 00:00, in ms. */
  weekStart: number;
  week: MeetingView[];
  weekLoading: boolean;
  /** The form is open. */
  formOpen: boolean;
  /** The meeting in the form. Null creates a new one. */
  editing: MeetingView | null;
  /** Scope of the edit, for a recurring meeting. */
  editScope: MeetingScope;
  /** Values that a chat gives the form. Null for the form of the Meetings view. */
  preset: MeetingPreset | null;
  /** Asks "This meeting or the series" before an edit or a cancel. */
  scopePrompt: { meeting: MeetingView; action: "edit" | "cancel" } | null;
}

/** Start values of the form when it opens from a chat. */
export interface MeetingPreset {
  title: string;
  roomId: string;
  invitees: { email: string; name: string }[];
  /** Local date as YYYY-MM-DD. */
  date?: string | null;
  /** Local time as HH:MM. */
  time?: string | null;
  minutes?: number | null;
}

export function mondayOf(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export const mtg: MeetingsUi = $state({
  mode: "list",
  weekStart: mondayOf(Date.now()),
  week: [],
  weekLoading: false,
  formOpen: false,
  editing: null,
  editScope: "occurrence",
  preset: null,
  scopePrompt: null,
});

const isRecurring = (m: MeetingView) => !!(m.seriesId || m.recurrence);

// ---------- week calendar ----------

let weekSeq = 0;
export async function loadWeek() {
  const mine = ++weekSeq;
  const from = new Date(mtg.weekStart);
  const to = new Date(mtg.weekStart);
  to.setDate(to.getDate() + 7);
  mtg.weekLoading = true;
  try {
    const list = await api.meetings({ from: from.toISOString(), to: to.toISOString() });
    if (mine === weekSeq) mtg.week = list;
  } catch (e) {
    if (mine === weekSeq) notify(t("notice.meetings.loadWeekFail", { error: errText(e) }));
  } finally {
    if (mine === weekSeq) mtg.weekLoading = false;
  }
}

export function setMode(mode: "list" | "week") {
  mtg.mode = mode;
  if (mode === "week") void loadWeek();
}

/** Moves the week by `delta` weeks. 0 jumps to the current week. */
export function shiftWeek(delta: number) {
  if (delta === 0) mtg.weekStart = mondayOf(Date.now());
  else {
    const d = new Date(mtg.weekStart);
    d.setDate(d.getDate() + delta * 7);
    mtg.weekStart = d.getTime();
  }
  void loadWeek();
}

async function refresh() {
  await Promise.all([loadMeetings(), mtg.mode === "week" ? loadWeek() : Promise.resolve()]);
}

// ---------- form ----------

export function openSchedule() {
  mtg.preset = null;
  mtg.editing = null;
  mtg.editScope = "occurrence";
  mtg.formOpen = true;
}

/** Opens the form. A recurring meeting asks for the scope first. */
export function requestEdit(m: MeetingView) {
  if (isRecurring(m)) mtg.scopePrompt = { meeting: m, action: "edit" };
  else startEdit(m, "occurrence");
}

function startEdit(m: MeetingView, scope: MeetingScope) {
  mtg.editing = m;
  mtg.editScope = scope;
  mtg.formOpen = true;
}

/**
 * Opens the form for a chat. The title is the space title and the space is set.
 * The invitees are the members without me. A direct chat invites the other person.
 */
export async function scheduleForRoom(room: RoomView, hint?: MeetingHint | null) {
  const members = await loadMembers(room.id);
  const seen = new Set<string>();
  const invitees: { email: string; name: string }[] = [];
  for (const m of members) {
    const email = m.email?.trim().toLowerCase();
    if (!email || m.personId === app.me?.id || email === app.me?.email?.toLowerCase() || seen.has(email)) continue;
    seen.add(email);
    invitees.push({ email, name: m.displayName || email });
  }
  if (hint) {
    // In a group space only the people that the chat names get an invite. The user can add more in the form.
    const named = room.isDirect ? invitees : matchPeople(hint.people, members, app.me?.id ?? null);
    mtg.preset = { title: hint.title, roomId: room.id, invitees: named, date: hint.date, time: hint.time, minutes: hint.minutes };
  } else {
    mtg.preset = { title: room.isDirect ? t("notice.meetings.withRoom", { title: room.title }) : room.title, roomId: room.id, invitees };
  }
  mtg.editing = null;
  mtg.editScope = "occurrence";
  mtg.formOpen = true;
  // The dialog lives in the registry and shows in every view. Show the chat behind it.
  if (app.view !== "messaging" || app.selectedId !== room.id) void selectRoom(room.id);
}

export function closeForm() {
  mtg.preset = null;
  mtg.formOpen = false;
  mtg.editing = null;
}

/** Saves the form. Returns true on success. */
export async function saveMeeting(input: NewMeeting): Promise<boolean> {
  try {
    if (mtg.editing) {
      await api.updateMeeting(mtg.editing.id, { ...input, scope: mtg.editScope });
      notify(t("notice.meetings.updated"));
    } else {
      await api.createMeeting(input);
      notify(t("notice.meetings.scheduled"));
    }
    await refresh();
    return true;
  } catch (e) {
    notify(t("notice.meetings.saveFail", { error: errText(e) }));
    return false;
  }
}

// ---------- cancel ----------

export function requestCancel(m: MeetingView) {
  if (isRecurring(m)) mtg.scopePrompt = { meeting: m, action: "cancel" };
  else confirmCancel(m, "occurrence");
}

function confirmCancel(m: MeetingView, scope: MeetingScope) {
  const series = scope === "series";
  app.confirm = {
    title: series ? t("notice.meetings.cancelSeries") : t("notice.meetings.cancelOne"),
    body: series ? t("notice.meetings.cancelSeriesBody", { title: m.title }) : t("notice.meetings.cancelOneBody", { title: m.title }),
    label: t("notice.meetings.cancelOne"),
    danger: true,
    run: async () => {
      try {
        await api.cancelMeeting(m.id, scope);
        notify(t("notice.meetings.canceled"));
        await refresh();
      } catch (e) {
        notify(t("notice.meetings.cancelFail", { error: errText(e) }));
      }
    },
  };
}

/** The user chose a scope in the prompt. */
export function chooseScope(scope: MeetingScope) {
  const p = mtg.scopePrompt;
  mtg.scopePrompt = null;
  if (!p) return;
  if (p.action === "edit") startEdit(p.meeting, scope);
  else confirmCancel(p.meeting, scope);
}

// ---------- copy ----------

/** Plain text invitation with time, link and dial in details. */
export function invitationText(m: MeetingView): string {
  const date = formatDateWith(m.start, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const when = { date, start: formatTime(m.start), end: formatTime(m.end), zone: m.timezone ?? "" };
  const lines = [m.title, "", m.timezone ? t("notice.meetings.inviteWhenZone", when) : t("notice.meetings.inviteWhen", when)];
  if (m.hostDisplayName) lines.push(t("notice.meetings.inviteHost", { name: m.hostDisplayName }));
  lines.push(t("notice.meetings.inviteJoin", { link: m.webLink }));
  if (m.meetingNumber) lines.push(t("notice.meetings.inviteNumber", { number: m.meetingNumber }));
  if (m.sipAddress) lines.push("SIP: " + m.sipAddress);
  if (m.agenda) lines.push("", m.agenda);
  return lines.join("\n");
}

export const copyMeetingLink = (m: MeetingView) => copyText(m.webLink);
export const copyInvitation = (m: MeetingView) => copyText(invitationText(m));

// ---------- reminders ----------

let timer: ReturnType<typeof setInterval> | undefined;

async function pollReminders() {
  try {
    for (const m of await api.dueMeetingReminders()) {
      if (muted()) continue;
      notify(t("notice.meetings.startsSoon", { title: m.title }), { label: t("top.join"), run: () => void joinMeetingLink(m.webLink, m.title) });
    }
  } catch {
    // The next poll tries again.
  }
}

/** Starts the poll for join reminders. Safe to call more than once. */
export function startMeetingReminders() {
  if (timer) return;
  void pollReminders();
  timer = setInterval(pollReminders, 30_000);
}

export function stopMeetingReminders() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
