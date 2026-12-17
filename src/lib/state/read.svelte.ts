// State of the read bridge. It starts when the session is ready and the bridge setting is not off.
import { api, onCoreEvent } from "../api";
import { createBridge, type Bridge } from "../bridge";
import { getSdk } from "../bridge/sdk";
import { app } from "./core.svelte";
import { refreshRooms } from "./rooms.svelte";

let bridge: Bridge | null = null;
let unlisten: (() => void) | null = null;

/** The setting "Extended Webex features" is on unless it is false. The key is "bridge". */
function bridgeEnabled(): boolean {
  return app.settings.bridge !== false;
}

/** Starts the bridge. Does nothing in demo mode, without a session or when it already runs. */
export async function startReadBridge() {
  if (bridge || !app.me || !bridgeEnabled()) return;
  const myId = app.me.id;
  const b = createBridge({
    myId,
    getSdk: async () => getSdk(await api.accessToken()),
    roomIds: () => app.rooms.map((r) => r.id),
    setMarker: (roomId, messageId, seenAt) => api.setServerReadMarker(roomId, messageId, seenAt),
    onMoved: () => void refreshRooms(),
  });
  bridge = b;
  unlisten = await onCoreEvent((e) => b.handle(e));
  void b.syncAll();
}

export function stopReadBridge() {
  bridge?.stop();
  bridge = null;
  unlisten?.();
  unlisten = null;
}

/** Reads the read markers from Webex again. "off" means the setting is off. "unavailable" means no SDK. */
export async function syncServerReadState(): Promise<{ status: "off" | "unavailable" | "done"; moved: number }> {
  if (!bridgeEnabled()) return { status: "off", moved: 0 };
  if (!bridge) await startReadBridge();
  if (!bridge) return { status: "unavailable", moved: 0 };
  const r = await bridge.syncAll();
  return r.available ? { status: "done", moved: r.moved } : { status: "unavailable", moved: 0 };
}

/** Id of the first unread message of the room, or null. */
export function firstUnreadId(roomId: string): Promise<string | null> {
  return api.firstUnread(roomId).catch(() => null);
}
