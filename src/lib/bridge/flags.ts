// Flags through the Webex SDK (S10). The flag plugin works on conversation activities, not on REST ids.
// These functions take the SDK instance as a parameter. They never log tokens.
// A failure returns null or false and never throws. The path is unconfirmed against a real account.
/* eslint-disable @typescript-eslint/no-explicit-any */

import { conversationServiceUrl } from "./catalog";
import { reportFail, reportOk } from "./status";

type Any = any;

export interface RemoteFlag {
  /** Url of the flag. The delete call needs it. */
  remoteId: string;
  messageId: string;
  roomId: string;
}

interface HydraId { cluster: string; type: string; uuid: string }

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Reads a REST id such as base64url("ciscospark://us/MESSAGE/uuid"). Returns null for other ids. */
export function parseHydraId(id: string): HydraId | null {
  try {
    const raw = atob(id.replace(/-/g, "+").replace(/_/g, "/"));
    const m = /^ciscospark:\/\/([^/]+)\/([A-Z_]+)\/([0-9a-fA-F-]{36})$/.exec(raw);
    return m ? { cluster: m[1], type: m[2], uuid: m[3] } : null;
  } catch {
    return null;
  }
}

/** Builds a REST id from its parts. */
export function hydraId(cluster: string, type: string, uuid: string): string {
  return b64(`ciscospark://${cluster}/${type}/${uuid}`);
}

/** The activity that the flag plugin needs, built from the REST ids. Returns null for unknown ids. */
export function activityFor(conversationBase: string, roomId: string, messageId: string) {
  const room = parseHydraId(roomId);
  const msg = parseHydraId(messageId);
  if (!room || !msg) return null;
  const target = `${conversationBase.replace(/\/$/, "")}/conversations/${room.uuid}`;
  return { url: `${target}/activities/${msg.uuid}`, target: { url: target } };
}

/** Flags a message on the server. Returns the url of the flag, or null. */
export async function createFlag(sdk: Any, roomId: string, messageId: string): Promise<string | null> {
  try {
    const base = await conversationServiceUrl(sdk);
    const activity = base && activityFor(base, roomId, messageId);
    if (!activity) { reportFail("saved", "Could not find the message for the flag"); return null; }
    const res = await sdk.internal.flag.create(activity);
    if (typeof res?.url !== "string") { reportFail("saved", "The flag came back without a url"); return null; }
    reportOk("saved");
    return res.url;
  } catch (e) {
    reportFail("saved", "Could not create the flag", e);
    return null;
  }
}

/** Removes a flag on the server. */
export async function deleteFlag(sdk: Any, remoteId: string): Promise<boolean> {
  try {
    await sdk.internal.flag.delete({ url: remoteId });
    reportOk("saved");
    return true;
  } catch (e) {
    reportFail("saved", "Could not remove the flag", e);
    return false;
  }
}

/** Lists my flags on the server. Returns null when the call fails, so the caller keeps its local flags.
 * cluster is the region of the ids, for example "us". Flags with other urls are skipped. */
export async function listFlags(sdk: Any, cluster = "us"): Promise<RemoteFlag[] | null> {
  try {
    const items: Any[] = (await sdk.internal.flag.list()) ?? [];
    const out: RemoteFlag[] = [];
    for (const f of items) {
      const msg = /\/activities\/([0-9a-fA-F-]{36})$/.exec(String(f?.["flag-item"] ?? ""));
      const room = /\/conversations\/([0-9a-fA-F-]{36})$/.exec(String(f?.["conversation-url"] ?? ""));
      if (!msg || !room || typeof f?.url !== "string") continue;
      out.push({ remoteId: f.url, messageId: hydraId(cluster, "MESSAGE", msg[1]), roomId: hydraId(cluster, "ROOM", room[1]) });
    }
    reportOk("saved");
    return out;
  } catch (e) {
    reportFail("saved", "Could not list the flags", e);
    return null;
  }
}
