// Entry points that start a call or open a meeting.
// Each one joins in rustyex when the build has the Webex SDK and the setting "Join meetings in rustyex" is on.
// Otherwise it opens the same meeting in the Webex app.
import { api } from "../api";
import { app, loadMembers, notify } from "../state.svelte";
import type { PersonalRoom, RoomView } from "../types";
import { errText, openExternal, spaceDeepLink } from "../util";
import { callBackendKind, inAppCallsAvailable } from "./availability";
import { openDeepLink } from "./external";
import { startCall } from "./service.svelte";
import { planDropIn } from "./dropIn";

/** True when the SDK runs the call. False means the external backend opens the Webex app. */
const inApp = () => callBackendKind(app.settings.inAppCalls) !== "external";
/** True when call buttons open the Webex app. Templates use it to pick a label. */
export const callsExternal = () => !inApp();
const NEEDS_SDK = "Calls by email address need the Webex SDK. See docs/SDK.md.";

/** Opens the space in the Webex app. Used when a space has no meeting link. */
async function openSpaceInWebex(room: RoomView) {
  try {
    await openDeepLink(spaceDeepLink(room.id));
    notify("This space has no meeting link. It opened in Webex.");
  } catch (e) { notify(errText(e)); }
}

/** Joins a meeting link in rustyex, for example from the Meetings view. */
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
      if (!info.meetingLink) { await openSpaceInWebex(room); return; }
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
      if (!info.meetingLink) { await openSpaceInWebex(room); return; }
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

/** The headphones button of a space. Joins the space meeting with audio only and the camera off. Without the SDK it opens the space in the Webex app. */
export async function audioDropIn(room: RoomView) {
  try {
    if (!inApp()) {
      await openDeepLink(spaceDeepLink(room.id));
      notify("Opened the space in Webex. Start the audio call there.");
      return;
    }
    const info = await api.roomMeetingInfo(room.id);
    const plan = planDropIn(true, room.title, room.id, info);
    if (plan.kind === "none") { notify("This space has no meeting link."); return; }
    if (plan.kind === "call") await startCall(plan.request);
  } catch (e) {
    notify("Could not join the audio call. " + errText(e));
  }
}

/** The Share content action of a chat. Starts the meeting in rustyex and shares the screen. */
export async function shareContent(room: RoomView) {
  if (room.isDirect) await callPerson(room, true, true);
  else await joinSpaceMeeting(room, true);
}

/** Audio or video call to a person by email, without a direct room. */
export async function callEmail(email: string, name: string, video: boolean) {
  if (!inApp()) {
    notify(!inAppCallsAvailable() ? NEEDS_SDK : "Turn on Join meetings in rustyex in the settings to call people.");
    return;
  }
  await startCall({ destination: email, title: name, video, fallbackUrl: null, direct: true });
}

/** Starts a personal room in rustyex. Opens the Webex app when in-app calls are off. The title defaults to my own room. */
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
