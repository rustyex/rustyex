import { describe, expect, it, vi } from "vitest";
import { createMockSdk } from "./mock";
import { fetchReadMarker, pushLastSeen } from "./read";
import { createBridge } from "./index";

describe("read bridge", () => {
  it("reads my marker and ignores other members", async () => {
    const sdk = createMockSdk("me", { r1: { lastSeenId: "m5", lastSeenDate: "2026-01-01T00:00:00.000Z" } });
    expect(await fetchReadMarker(sdk, "r1", "me")).toEqual({ roomId: "r1", lastSeenId: "m5", lastSeenDate: "2026-01-01T00:00:00.000Z" });
    expect(await fetchReadMarker(sdk, "r2", "me")).toBeNull();
  });

  it("returns null and false when the SDK throws", async () => {
    const bad: any = { memberships: { listWithReadStatus: async () => { throw new Error("x"); }, updateLastSeen: async () => { throw new Error("x"); } } };
    expect(await fetchReadMarker(bad, "r1", "me")).toBeNull();
    expect(await pushLastSeen(bad, "r1", "m1")).toBe(false);
  });

  it("syncs all spaces into the core and reports moves once", async () => {
    const sdk = createMockSdk("me", { r1: { lastSeenId: "a", lastSeenDate: "d" }, r2: { lastSeenId: "b", lastSeenDate: "d" } });
    const setMarker = vi.fn(async (roomId: string) => roomId === "r1");
    const onMoved = vi.fn();
    const b = createBridge({ getSdk: async () => sdk, myId: "me", roomIds: () => ["r1", "r2", "r3"], setMarker, onMoved });
    await b.syncAll();
    expect(setMarker).toHaveBeenCalledTimes(2);
    expect(onMoved).toHaveBeenCalledTimes(1);
  });

  it("sends the last message of a read space, debounced", async () => {
    vi.useFakeTimers();
    const sdk = createMockSdk("me");
    const b = createBridge({ getSdk: async () => sdk, myId: "me", roomIds: () => [], setMarker: async () => false, onMoved: () => {}, pushDelayMs: 100 });
    b.handle({ kind: "readMarkerChanged", roomId: "r1", messageId: "m1" });
    b.handle({ kind: "readMarkerChanged", roomId: "r1", messageId: "m2" });
    await vi.advanceTimersByTimeAsync(150);
    expect(sdk.seen).toEqual([{ id: "m2", roomId: "r1" }]);
    b.stop();
    vi.useRealTimers();
  });

  it("does nothing when the SDK fails to load", async () => {
    const setMarker = vi.fn(async () => true);
    const b = createBridge({ getSdk: async () => { throw new Error("no sdk"); }, myId: "me", roomIds: () => ["r1"], setMarker, onMoved: () => {} });
    await b.syncAll();
    expect(setMarker).not.toHaveBeenCalled();
  });
});
