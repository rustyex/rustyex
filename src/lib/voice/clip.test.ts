import { describe, expect, it } from "vitest";
import { clipFileName, demoToneWav, extForMime, fallBackToNative, formatClipTime, hasNativeRecorder, isPermissionError, levelFromBytes, peaksFromSamples, pickMimeType, pickRecorder, reducePeaks } from "./clip";

describe("pickMimeType", () => {
  it("prefers mp4 over webm", () => {
    expect(pickMimeType(() => true)).toBe("audio/mp4;codecs=mp4a.40.2");
    expect(pickMimeType((t) => t.startsWith("audio/webm"))).toBe("audio/webm;codecs=opus");
  });
  it("returns null when nothing works", () => {
    expect(pickMimeType(() => false)).toBeNull();
  });
});

describe("file names", () => {
  it("maps types to extensions", () => {
    expect(extForMime("audio/mp4;codecs=mp4a.40.2")).toBe("m4a");
    expect(extForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(extForMime("audio/wav")).toBe("wav");
    expect(extForMime("x/y")).toBe("bin");
  });
  it("builds a readable name", () => {
    expect(clipFileName(new Date(2026, 11, 17, 14, 5, 9), "audio/mp4")).toBe("Voice clip 2026-12-17 14-05-09.m4a");
  });
});

describe("formatClipTime", () => {
  it("formats minutes and seconds", () => {
    expect(formatClipTime(0)).toBe("0:00");
    expect(formatClipTime(65.9)).toBe("1:05");
    expect(formatClipTime(-3)).toBe("0:00");
    expect(formatClipTime(NaN)).toBe("0:00");
  });
});

describe("peaks", () => {
  it("reduces levels to the number of bars by the peak", () => {
    expect(reducePeaks([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
  });
  it("pads an empty list with zeros", () => {
    expect(reducePeaks([], 3)).toEqual([0, 0, 0]);
  });
  it("keeps the bar count when there are fewer levels than bars", () => {
    expect(reducePeaks([0.5], 4)).toHaveLength(4);
  });
  it("reads the absolute value of samples", () => {
    expect(peaksFromSamples([0, -0.8, 0.2, 0.1], 2)).toEqual([0.8, 0.2]);
  });
  it("gives a level of zero for silence", () => {
    expect(levelFromBytes([128, 128, 128])).toBe(0);
    expect(levelFromBytes([255, 0, 255, 0])).toBe(1);
  });
});

describe("demoToneWav", () => {
  it("writes a valid WAV header and the right length", () => {
    const wav = demoToneWav(1, 8000);
    const text = (o: number, n: number) => String.fromCharCode(...wav.slice(o, o + n));
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 4)).toBe("WAVE");
    expect(wav.length).toBe(44 + 8000 * 2);
  });
});

describe("pickRecorder", () => {
  it("uses the demo outside the app", () => {
    expect(pickRecorder({ tauri: false, os: "linux", webAudio: false })).toBe("demo");
  });
  it("prefers the webview and falls back to Rust on Linux and Windows", () => {
    expect(pickRecorder({ tauri: true, os: "linux", webAudio: true })).toBe("web");
    expect(pickRecorder({ tauri: true, os: "linux", webAudio: false })).toBe("native");
    expect(pickRecorder({ tauri: true, os: "windows", webAudio: true })).toBe("web");
    expect(pickRecorder({ tauri: true, os: "windows", webAudio: false })).toBe("native");
    expect(pickRecorder({ tauri: true, os: "macos", webAudio: false })).toBe("web");
  });
  it("has the Rust recorder off macOS only", () => {
    expect(hasNativeRecorder("linux")).toBe(true);
    expect(hasNativeRecorder("windows")).toBe(true);
    expect(hasNativeRecorder("macos")).toBe(false);
  });
  it("retries in Rust on Linux even after a denial", () => {
    const denied = { name: "NotAllowedError" };
    const broken = { name: "NotSupportedError" };
    expect(fallBackToNative("linux", denied)).toBe(true);
    expect(fallBackToNative("linux", broken)).toBe(true);
    expect(fallBackToNative("windows", denied)).toBe(false);
    expect(fallBackToNative("windows", broken)).toBe(true);
    expect(fallBackToNative("macos", broken)).toBe(false);
  });
  it("keeps a denied permission", () => {
    expect(isPermissionError({ name: "NotAllowedError" })).toBe(true);
    expect(isPermissionError({ name: "NotSupportedError" })).toBe(false);
    expect(isPermissionError(null)).toBe(false);
  });
});
