// Pure helpers for device lists and the saved device choice.

export type DeviceKind = "audioinput" | "videoinput" | "audiooutput";

export interface DeviceInfo {
  deviceId: string;
  label: string;
  kind: DeviceKind;
}

export interface DeviceLists {
  mics: DeviceInfo[];
  cameras: DeviceInfo[];
  speakers: DeviceInfo[];
}

const NAMES: Record<DeviceKind, string> = { audioinput: "Microphone", videoinput: "Camera", audiooutput: "Speaker" };

/** Splits the result of enumerateDevices. Empty labels get a numbered name. */
export function splitDevices(list: { deviceId: string; label: string; kind: string }[]): DeviceLists {
  const out: DeviceLists = { mics: [], cameras: [], speakers: [] };
  const count: Record<DeviceKind, number> = { audioinput: 0, videoinput: 0, audiooutput: 0 };
  for (const d of list) {
    if (d.kind !== "audioinput" && d.kind !== "videoinput" && d.kind !== "audiooutput") continue;
    count[d.kind] += 1;
    const info: DeviceInfo = { deviceId: d.deviceId, label: d.label || NAMES[d.kind] + " " + count[d.kind], kind: d.kind };
    (d.kind === "audioinput" ? out.mics : d.kind === "videoinput" ? out.cameras : out.speakers).push(info);
  }
  return out;
}

export interface DeviceChoice {
  /** The device to use. null means the system default. */
  id: string | null;
  /** True when a saved device is gone and rustyex fell back to the default. */
  missing: boolean;
}

/** Checks a saved device id against the present devices. */
export function resolveDevice(saved: string | null | undefined, present: DeviceInfo[]): DeviceChoice {
  if (!saved) return { id: null, missing: false };
  if (present.some((d) => d.deviceId === saved)) return { id: saved, missing: false };
  return { id: null, missing: true };
}

/** True when the device list has no labels. The browser shows labels only after a permission grant. */
export function needsPermission(list: { label: string }[]): boolean {
  return list.length > 0 && list.every((d) => !d.label);
}

/** Converts an RMS value of 0 to 1 into a meter fill of 0 to 1. Uses a dB scale from -60 to 0. */
export function meterLevel(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db + 60) / 60));
}
