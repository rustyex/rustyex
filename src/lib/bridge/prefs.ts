// Notification levels through the Webex SDK (S15). These functions take the SDK instance as a parameter.
// They never log tokens. A failure returns false and never throws.
// The conversation calls are from internal-plugin-conversation. The way to find the conversation of a
// space is unconfirmed. Without it the level stays local and the core marks it not synced.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NotifyLevel } from "../types";
import { conversationServiceUrl } from "./catalog";
import { reportFail, reportOk } from "./status";

type Any = any;

/** Decodes the uuid from a Webex room id. Returns null when the id has another shape. */
export function roomUuid(roomId: string): string | null {
  try {
    const text = atob(roomId.replace(/-/g, "+").replace(/_/g, "/"));
    const m = /\/ROOM\/([0-9a-f-]{36})$/i.exec(text);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Names of the SDK calls that a level needs, in order. Mentions only mutes messages and keeps mentions. */
export function callsFor(level: NotifyLevel): string[] {
  switch (level) {
    case "all": return ["unmuteMessages", "unmuteMentions"];
    case "mentions": return ["muteMessages", "unmuteMentions"];
    case "off": return ["muteMessages", "muteMentions"];
  }
}

/** Pushes the level of a space to Webex. Returns true when every call worked. */
export async function pushNotifyLevel(sdk: Any, roomId: string, level: NotifyLevel): Promise<boolean> {
  try {
    const uuid = roomUuid(roomId);
    const conv = sdk?.internal?.conversation;
    if (!uuid || !conv) { reportFail("notifyLevels", uuid ? "The conversation plugin is missing" : "Unknown space id"); return false; }
    const base = await conversationServiceUrl(sdk);
    if (!base) { reportFail("notifyLevels", "The conversation service is unknown"); return false; }
    const url = `${base}/conversations/${uuid}`;
    const conversation = await conv.get({ url });
    for (const name of callsFor(level)) {
      if (typeof conv[name] !== "function") { reportFail("notifyLevels", "The SDK lacks a mute call"); return false; }
      await conv[name](conversation);
    }
    reportOk("notifyLevels");
    return true;
  } catch (e) {
    reportFail("notifyLevels", "Could not set the level", e);
    return false;
  }
}
