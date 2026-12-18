// Pure helpers for voice clips. The recorder and the player use them.
import type { Os } from "../platform";

/** Longest clip in seconds. The recorder stops by itself at this length. */
export const MAX_CLIP_SECONDS = 600;
/** Number of bars that a waveform shows. */
export const WAVE_BARS = 48;

/** Formats the preferred types first. Safari based webviews write mp4, Chromium writes webm. */
const MIME_CANDIDATES = [
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
];

/** The first type that the browser can record. Null when none works. */
export function pickMimeType(isSupported: (type: string) => boolean): string | null {
  return MIME_CANDIDATES.find((t) => isSupported(t)) ?? null;
}

/** File extension for a recorder type. */
export function extForMime(mime: string): string {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (base === "audio/mp4" || base === "audio/x-m4a") return "m4a";
  if (base === "audio/webm") return "webm";
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/wav" || base === "audio/x-wav") return "wav";
  if (base === "audio/mpeg") return "mp3";
  return "bin";
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A file name like "Voice clip 2026-12-17 14-05-09.m4a". */
export function clipFileName(now: Date, mime: string): string {
  const d = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  const t = pad(now.getHours()) + "-" + pad(now.getMinutes()) + "-" + pad(now.getSeconds());
  return "Voice clip " + d + " " + t + "." + extForMime(mime);
}

/** Formats seconds as m:ss. */
export function formatClipTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(s / 60) + ":" + pad(s % 60);
}

/** Reduces levels from 0 to 1 to a fixed number of bars. Each bar is the peak of its slice. */
export function reducePeaks(levels: number[], bars: number = WAVE_BARS): number[] {
  if (bars <= 0) return [];
  if (levels.length === 0) return new Array(bars).fill(0);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * levels.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / bars));
    let peak = 0;
    for (let j = from; j < Math.min(to, levels.length); j++) peak = Math.max(peak, levels[j]);
    out.push(Math.min(1, Math.max(0, peak)));
  }
  return out;
}

/** Peaks of decoded audio samples. Each bar is the largest absolute sample of its slice. */
export function peaksFromSamples(samples: ArrayLike<number>, bars: number = WAVE_BARS): number[] {
  if (bars <= 0) return [];
  if (samples.length === 0) return new Array(bars).fill(0);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * samples.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * samples.length) / bars));
    let peak = 0;
    for (let j = from; j < Math.min(to, samples.length); j++) peak = Math.max(peak, Math.abs(samples[j]));
    out.push(Math.min(1, peak));
  }
  return out;
}

/** Root mean square level of time domain bytes from an AnalyserNode. Values are 0 to 255 around 128. */
export function levelFromBytes(bytes: ArrayLike<number>): number {
  if (bytes.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) {
    const v = (bytes[i] - 128) / 128;
    sum += v * v;
  }
  // Speech is quiet in RMS terms. The factor makes a normal voice fill about half the bar.
  return Math.min(1, Math.sqrt(sum / bytes.length) * 3);
}

/** A 16 bit mono WAV file of a sine tone. Demo mode records this instead of the microphone. */
export function demoToneWav(seconds: number, sampleRate = 8000, freq = 330): Uint8Array {
  const n = Math.max(1, Math.floor(seconds * sampleRate));
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // A slow swell keeps the demo tone from sounding like a test signal.
    const env = 0.15 * (0.5 + 0.5 * Math.sin((i / sampleRate) * 2));
    v.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * env * 32767), true);
  }
  return new Uint8Array(buf);
}

export type RecorderWay = "demo" | "web" | "native";

/** True when rustyex can record in Rust through cpal. Linux and Windows have the recorder. */
export function hasNativeRecorder(os: Os): boolean {
  return os === "linux" || os === "windows";
}

/** Which recorder to use. The demo has no microphone. Linux and Windows record in Rust when the webview cannot. */
export function pickRecorder(o: { tauri: boolean; os: Os; webAudio: boolean }): RecorderWay {
  if (!o.tauri) return "demo";
  if (o.webAudio) return "web";
  return hasNativeRecorder(o.os) ? "native" : "web";
}

/** A denied permission must reach the user. Other errors may mean the webview cannot record. */
export function isPermissionError(e: unknown): boolean {
  return (e as { name?: string } | null)?.name === "NotAllowedError";
}

/** True when a failed webview recording should retry with the Rust recorder.
 *  Windows keeps a denied permission, because WebView2 asks the user.
 *  Linux retries on every error. Tauri sets no permission handler there, so WebKitGTK denies
 *  the microphone without asking. */
export function fallBackToNative(os: Os, e: unknown): boolean {
  if (!hasNativeRecorder(os)) return false;
  return os === "linux" || !isPermissionError(e);
}
