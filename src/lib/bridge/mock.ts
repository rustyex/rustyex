// A fake SDK for demo mode and tests. It has the two membership calls that the read bridge uses.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface MockSdk {
  memberships: {
    listWithReadStatus: (q: { roomId: string }) => Promise<{ items: any[] }>;
    updateLastSeen: (m: { id: string; roomId: string }) => Promise<void>;
  };
  /** Messages that updateLastSeen received, oldest first. */
  seen: { id: string; roomId: string }[];
}

/** Creates a fake SDK. `markers` maps a room id to the last seen message of `myId`. */
export function createMockSdk(myId: string, markers: Record<string, { lastSeenId: string; lastSeenDate: string }> = {}): MockSdk {
  const seen: { id: string; roomId: string }[] = [];
  return {
    seen,
    memberships: {
      listWithReadStatus: async ({ roomId }) => {
        const m = markers[roomId];
        return { items: [{ personId: "other", lastSeenId: "x", lastSeenDate: "2000-01-01T00:00:00.000Z" }, ...(m ? [{ personId: myId, ...m }] : [])] };
      },
      updateLastSeen: async (m) => { seen.push(m); },
    },
  };
}
