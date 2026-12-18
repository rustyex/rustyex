import { api } from "../api";
import type { MessageView } from "../types";
import { t } from "../i18n.svelte";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import type { View } from "./core.svelte";

// ---------- views ----------

export function setView(v: View) {
  app.view = v;
  app.menu = null;
  if (v === "meetings") void loadMeetings();
  if (v === "mentions") void loadMentions();
  if (v === "threads") void loadThreads();
}

export async function loadThreads(quiet = false) {
  if (!quiet) app.threadsLoading = true;
  try { app.threads = await api.threads(); } catch (e) { if (!quiet) notify(t("notice.views.threadsFail", { error: errText(e) })); }
  finally { app.threadsLoading = false; }
}

let threadsTimer: ReturnType<typeof setTimeout> | undefined;
/** Reloads the Threads view soon, when it is open. Many events cause one reload. */
export function refreshThreadsSoon() {
  if (app.view !== "threads") return;
  clearTimeout(threadsTimer);
  threadsTimer = setTimeout(() => void loadThreads(true), 250);
}

/** Unread thread replies in rooms that are not muted. */
export function totalThreadUnread(): number {
  return app.rooms.reduce((n, r) => n + (!r.muted ? r.threadUnread : 0), 0);
}

/** True when a message belongs in the main timeline. */
export const inTimeline = (m: MessageView) => !m.parentId || app.settings.showThreadReplies;

export async function loadMeetings() {
  app.meetingsLoading = true;
  try { app.meetings = await api.meetings(); } catch (e) { notify(t("notice.views.meetingsFail", { error: errText(e) })); }
  finally { app.meetingsLoading = false; }
}

export async function loadMentions() {
  app.mentionsLoading = true;
  try { app.mentions = await api.mentions(); } catch (e) { notify(t("notice.views.mentionsFail", { error: errText(e) })); }
  finally { app.mentionsLoading = false; }
}

export function totalMentions(): number {
  return app.rooms.reduce((n, r) => n + (r.mentionCount > 0 && !r.muted ? r.mentionCount : 0), 0);
}
