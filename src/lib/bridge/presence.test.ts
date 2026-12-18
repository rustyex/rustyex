import { describe, expect, it } from "vitest";
import { availabilityOf, createLivePresence, createMockPresenceSdk, fromWebexStatus, parseUpdate, setMyStatus, toWebexStatus, uuidOf } from "./presence";

describe("presence bridge", () => {
  it("maps statuses", () => {
    expect(fromWebexStatus("dnd")).toBe("DoNotDisturb");
    expect(fromWebexStatus("ooo")).toBe("OutOfOffice");
    expect(fromWebexStatus("unknown")).toBeNull();
    expect(toWebexStatus("away")).toBe("inactive");
    expect(availabilityOf("DoNotDisturb")).toBe("dnd");
    expect(availabilityOf("meeting")).toBe("active");
  });

  it("parses flat and nested status objects", () => {
    expect(parseUpdate({ subject: "a", status: "active" })).toEqual({ id: "a", status: "active" });
    expect(parseUpdate({ subject: "a", status: { status: "dnd" } })).toEqual({ id: "a", status: "DoNotDisturb" });
    expect(parseUpdate({ subject: "a" })).toBeNull();
    expect(parseUpdate({ status: "active" })).toBeNull();
  });

  it("sets my status", async () => {
    const sdk = createMockPresenceSdk();
    expect(await setMyStatus(sdk, "dnd", 1800)).toBe(true);
    expect(sdk.statuses).toEqual([{ status: "dnd", ttl: 1800 }]);
    expect(await setMyStatus({}, "dnd")).toBe(false);
  });

  it("subscribes once and passes live updates", async () => {
    const sdk = createMockPresenceSdk({ a: "active" });
    const got: unknown[] = [];
    const live = createLivePresence({ getSdk: async () => sdk, onUpdate: (l) => got.push(...l) });
    await live.track(["a", "b"]);
    await live.track(["a", "b"]);
    expect(sdk.subscribed).toEqual(["a", "b"]);
    sdk.emit("b", "meeting");
    expect(got).toEqual([{ id: "a", status: "active" }, { id: "b", status: "meeting" }]);
    live.stop();
    sdk.emit("b", "active");
    expect(got.length).toBe(2);
  });

  it("stops trying when the SDK fails", async () => {
    const live = createLivePresence({ getSdk: async () => { throw new Error("x"); }, onUpdate: () => {} });
    await live.track(["a"]);
    expect(live.working).toBe(false);
  });
});

describe("uuidOf", () => {
  const uuid = "0d4c7b2e-1a2b-4c3d-8e9f-001122334455";
  it("reads the uuid from a People API id", () => {
    expect(uuidOf(btoa("ciscospark://us/PEOPLE/" + uuid))).toBe(uuid);
    expect(uuidOf(uuid)).toBe(uuid);
    expect(uuidOf("not an id")).toBeNull();
  });
});
