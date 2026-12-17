// The "external" call backend. It opens a meeting in the Webex app and runs no call engine.
// The default build uses it, because that build has no Webex SDK.
import { isTauri } from "../api";
import { openExternal } from "../util";

/** Opens a meeting web link. The Webex site then hands the meeting to the Webex app. */
export async function openMeetingInWebex(url: string): Promise<void> {
  await openExternal(url);
}

/** Opens a webexteams:// deep link in the Webex app. Other links fail. */
export async function openDeepLink(url: string): Promise<void> {
  if (!/^webexteams:\/\//i.test(url)) throw new Error("Not a Webex deep link.");
  if (!isTauri) { window.open(url, "_blank", "noopener,noreferrer"); return; }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

