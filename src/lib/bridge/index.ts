// The Webex bridge (S01). It keeps the read markers of rustyex and Webex equal.
// Without the SDK or after an error, rustyex keeps its local markers and shows no error.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { CoreEvent } from "../types";
import { fetchReadMarker, pushLastSeen } from "./read";
import { reportFail } from "./status";

type Any = any;

export interface BridgeDeps {
  /** Returns the shared SDK instance. */
  getSdk: () => Promise<Any>;
  myId: string;
  /** Ids of the spaces to read at start. */
  roomIds: () => string[];
  /** Stores a marker in the core. Returns true when it moved. */
  setMarker: (roomId: string, messageId: string, seenAt: string) => Promise<boolean>;
  /** Called after a marker moved, so the UI reloads the room list. */
  onMoved: () => void;
  /** Delay before the bridge sends a last seen mark. A newer mark for the same space replaces it. */
  pushDelayMs?: number;
}

export interface Bridge {
  /** Reads the markers of all spaces. Returns false in "available" when the SDK is missing, and the count of markers that moved. */
  syncAll: () => Promise<{ available: boolean; moved: number }>;
  /** Handles a core event. Ignores events that are not about read markers. */
  handle: (e: CoreEvent) => void;
  stop: () => void;
}

const PARALLEL = 4;
const NOW_ISO = () => new Date().toISOString();

export function createBridge(deps: BridgeDeps): Bridge {
  let stopped = false;
  let sdk: Any | null = null;
  let failed = false;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  async function sdkOrNull(): Promise<Any | null> {
    if (stopped || failed) return null;
    if (sdk) return sdk;
    try {
      sdk = await deps.getSdk();
    } catch (e) {
      failed = true;
      reportFail("readMarkers", "The SDK did not start", e);
    }
    return sdk;
  }

  async function pull(roomId: string): Promise<boolean> {
    const s = await sdkOrNull();
    if (!s) return false;
    const marker = await fetchReadMarker(s, roomId, deps.myId);
    if (!marker?.lastSeenId) return false;
    try {
      return await deps.setMarker(roomId, marker.lastSeenId, marker.lastSeenDate ?? NOW_ISO());
    } catch {
      return false;
    }
  }

  async function syncAll() {
    if (!(await sdkOrNull())) return { available: false, moved: 0 };
    const ids = deps.roomIds();
    let moved = 0;
    let next = 0;
    const worker = async () => {
      while (!stopped && next < ids.length) {
        const id = ids[next++];
        if (await pull(id)) moved++;
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, worker));
    if (moved > 0 && !stopped) deps.onMoved();
    return { available: true, moved };
  }

  function push(roomId: string, messageId: string) {
    const old = timers.get(roomId);
    if (old) clearTimeout(old);
    timers.set(roomId, setTimeout(() => {
      timers.delete(roomId);
      void sdkOrNull().then((s) => { if (s) void pushLastSeen(s, roomId, messageId); });
    }, deps.pushDelayMs ?? 500));
  }

  return {
    syncAll,
    handle(e) {
      if (stopped) return;
      if (e.kind === "readMarkerChanged") push(e.roomId, e.messageId);
      else if (e.kind === "readMarkerMoved") void pull(e.roomId).then((moved) => { if (moved && !stopped) deps.onMoved(); });
    },
    stop() {
      stopped = true;
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    },
  };
}
