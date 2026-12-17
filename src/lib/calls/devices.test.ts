import { describe, expect, it } from "vitest";
import { meterLevel, needsPermission, resolveDevice, splitDevices } from "./devices";

const mic = { deviceId: "m1", label: "Built-in Mic", kind: "audioinput" as const };
const cam = { deviceId: "c1", label: "FaceTime", kind: "videoinput" as const };

describe("resolveDevice", () => {
  it("uses the default when nothing is saved", () => {
    expect(resolveDevice(null, [mic])).toEqual({ id: null, missing: false });
  });
  it("keeps a saved device that is present", () => {
    expect(resolveDevice("m1", [mic])).toEqual({ id: "m1", missing: false });
  });
  it("falls back to the default when the device is gone", () => {
    expect(resolveDevice("m9", [mic])).toEqual({ id: null, missing: true });
  });
});

describe("splitDevices", () => {
  it("groups by kind and names empty labels", () => {
    const r = splitDevices([mic, cam, { deviceId: "m2", label: "", kind: "audioinput" }, { deviceId: "x", label: "", kind: "other" }]);
    expect(r.mics.map((d) => d.label)).toEqual(["Built-in Mic", "Microphone 2"]);
    expect(r.cameras).toHaveLength(1);
    expect(r.speakers).toHaveLength(0);
  });
});

describe("needsPermission", () => {
  it("is true when every label is empty", () => {
    expect(needsPermission([{ label: "" }])).toBe(true);
    expect(needsPermission([{ label: "A" }])).toBe(false);
    expect(needsPermission([])).toBe(false);
  });
});

describe("meterLevel", () => {
  it("maps silence to 0 and full scale to 1", () => {
    expect(meterLevel(0)).toBe(0);
    expect(meterLevel(1)).toBe(1);
    expect(meterLevel(0.01)).toBeCloseTo(1 / 3, 2);
  });
});
