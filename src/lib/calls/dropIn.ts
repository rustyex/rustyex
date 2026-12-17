// Audio drop in from a space. Joins the space meeting with the microphone on and the camera off.
import type { CallRequest } from "./service.svelte";

export interface DropInInfo {
  sipAddress: string | null;
  meetingLink: string | null;
}

export type DropInPlan =
  | { kind: "call"; request: CallRequest }
  | { kind: "webex" }
  | { kind: "none" };

/**
 * Decides what the headphones button does.
 * With in-app calls it starts an audio only call at once. The pre-join sheet is skipped.
 * Without in-app calls it opens the space in the Webex app.
 */
export function planDropIn(inApp: boolean, title: string, roomId: string, info: DropInInfo): DropInPlan {
  if (!inApp) return { kind: "webex" };
  const destination = info.sipAddress ?? info.meetingLink;
  if (!destination) return { kind: "none" };
  return {
    kind: "call",
    request: { destination, title, video: false, fallbackUrl: info.meetingLink, skipPreJoin: true, roomId },
  };
}
