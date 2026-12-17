// Entry points that start a call or open the browser.
// Each one joins in rustex when the setting "Join meetings in rustex" is on.
// Otherwise it opens the same meeting in the browser.
import { api } from "../api";
import { app, loadMembers, notify } from "../state.svelte";
import type { PersonalRoom, RoomView } from "../types";
import { errText, openExternal } from "../util";
import { startCall } from "./service.svelte";

const inApp = () => app.settings.inAppCalls;

/** Joins a meeting link in rustex, for example from the Meetings view. */
export async function joinMeetingLink(link: string | null, title: string, roomId: string | null = null) {
  if (!link) { notify("No meeting link is available."); return; }
  if (!inApp()) { await openInBrowser(link); return; }
  await startCall({ destination: link, title, video: true, fallbackUrl: link, roomId });
}

/** The Meet button of a space. Uses the SIP address when the space has one. With share, the call starts screen sharing at once. */
export async function joinSpaceMeeting(room: RoomView, share = false) {
  try {
    const info = await api.roomMeetingInfo(room.id);
    if (!inApp()) {
      if (!info.meetingLink) { notify("This space has no meeting link."); return; }
      await openInBrowser(info.meetingLink);
      return;
    }
    const destination = info.sipAddress ?? info.meetingLink;
    if (!destination) { notify("This space has no meeting link."); return; }
    await startCall({ destination, title: room.title, video: true, fallbackUrl: info.meetingLink, startShare: share, roomId: room.id });
  } catch (e) {
    notify("Could not start the meeting. " + errText(e));
  }
}

/** Audio call or video call to the other person of a direct room. With share, the call starts screen sharing at once. */
export async function callPerson(room: RoomView, video: boolean, share = false) {
  try {
    if (!inApp()) {
      const info = await api.roomMeetingInfo(room.id);
      if (!info.meetingLink) { notify("Turn on Join meetings in rustex in the settings to call people."); return; }
      await openInBrowser(info.meetingLink);
      return;
    }
    const members = await loadMembers(room.id);
    const other = members.find((m) => m.personId !== app.me?.id && m.email);
    if (!other?.email) { notify("Could not find the email address of " + room.title + "."); return; }
    let fallbackUrl: string | null = null;
    try { fallbackUrl = (await api.roomMeetingInfo(room.id)).meetingLink; } catch { /* no fallback */ }
    await startCall({ destination: other.email, title: room.title, video, fallbackUrl, direct: true, startShare: share, roomId: room.id });
  } catch (e) {
    notify("Could not start the call. " + errText(e));
  }
}

/** The Share content action of a chat. Starts the meeting in rustex and shares the screen. */
export async function shareContent(room: RoomView) {
  if (room.isDirect) await callPerson(room, true, true);
  else await joinSpaceMeeting(room, true);
}

/** Audio or video call to a person by email, without a direct room. */
export async function callEmail(email: string, name: string, video: boolean) {
  if (!inApp()) { notify("Turn on Join meetings in rustex in the settings to call people."); return; }
  await startCall({ destination: email, title: name, video, fallbackUrl: null, direct: true });
}

/** Starts a personal room in rustex. Opens the browser when in-app calls are off. The title defaults to my own room. */
export async function startPersonalMeeting(room: PersonalRoom, title = "My personal room") {
  const destination = room.sipAddress ?? room.link;
  if (!inApp() || !destination) {
    if (!room.link) { notify(title === "My personal room" ? "Your personal room has no link." : "This personal room has no link."); return; }
    await openInBrowser(room.link);
    return;
  }
  await startCall({ destination, title, video: true, fallbackUrl: room.link });
}

export async function openInBrowser(url: string | null) {
  if (!url) { notify("No meeting link is available."); return; }
  try { await openExternal(url); } catch (e) { notify(errText(e)); }
}
