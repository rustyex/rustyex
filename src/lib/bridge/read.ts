// Read state through the Webex SDK (S01). These functions take the SDK instance as a parameter.
// They never log tokens. A failure returns null or false and never throws.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ServerReadMarker } from "../types";

type Any = any;

/** Reads my read marker of one space with webex.memberships.listWithReadStatus. */
export async function fetchReadMarker(sdk: Any, roomId: string, myId: string): Promise<ServerReadMarker | null> {
  try {
    const res = await sdk.memberships.listWithReadStatus({ roomId });
    const items: Any[] = res?.items ?? (Array.isArray(res) ? res : []);
    const mine = items.find((m) => m?.personId === myId);
    if (!mine) return null;
    return {
      roomId,
      lastSeenId: typeof mine.lastSeenId === "string" ? mine.lastSeenId : null,
      lastSeenDate: typeof mine.lastSeenDate === "string" ? mine.lastSeenDate : null,
    };
  } catch {
    return null;
  }
}

/** Tells Webex that I saw the message. The other clients of mine then show the space as read. */
export async function pushLastSeen(sdk: Any, roomId: string, messageId: string): Promise<boolean> {
  try {
    await sdk.memberships.updateLastSeen({ id: messageId, roomId });
    return true;
  } catch {
    return false;
  }
}
