// Records a voice clip with MediaRecorder. In demo mode it makes a short tone instead of using the microphone.
// On Linux WebKitGTK may lack getUserMedia or MediaRecorder. rustyex then records in Rust through cpal.
// Windows uses the same Rust recorder when WebView2 fails to capture.
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../api";
import { OS } from "../platform";
import { MAX_CLIP_SECONDS, clipFileName, demoToneWav, hasNativeRecorder, isPermissionError, levelFromBytes, pickMimeType, pickRecorder, reducePeaks } from "./clip";

export interface RecordedClip {
  file: File;
  seconds: number;
  /** Bars from 0 to 1 for the waveform. */
  peaks: number[];
}

export interface ActiveRecording {
  /** Stops and returns the clip. */
  stop(): Promise<RecordedClip>;
  /** Stops and drops the audio. */
  cancel(): void;
}

const TICK_MS = 60;

/**
 * Starts a recording. onLevel gets the loudness from 0 to 1 about every 60 ms.
 * onLimit runs when the maximum length is reached. The clip is then ready from stop().
 * Rejects with the error of getUserMedia when the microphone is not available.
 */
export async function startRecording(
  onLevel: (level: number) => void,
  onLimit: () => void,
  micDeviceId: string | null = null,
): Promise<ActiveRecording> {
  const way = pickRecorder({ tauri: isTauri, os: OS, webAudio: hasWebRecorder() });
  if (way === "demo") return startDemo(onLevel, onLimit);
  if (way === "native") return startNative(onLevel, onLimit);
  try {
    return await startReal(onLevel, onLimit, micDeviceId);
  } catch (e) {
    // A webview can offer the API and still fail to capture. Linux and Windows then try the Rust recorder.
    if (hasNativeRecorder(OS) && !isPermissionError(e)) return startNative(onLevel, onLimit);
    throw e;
  }
}

function hasWebRecorder(): boolean {
  return !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

/** The last cancel of the Rust recorder. A new start waits for it, so a late cancel cannot stop the new clip. */
let lastCancel: Promise<unknown> = Promise.resolve();

/** Records with cpal in Rust. The level comes from the command mic_level. The clip is a WAV file.
 *  It always uses the default input device of the system. */
async function startNative(onLevel: (level: number) => void, onLimit: () => void): Promise<ActiveRecording> {
  await lastCancel;
  await invoke("mic_start");
  const levels: number[] = [];
  const started = performance.now();
  let limitHit = false;
  let busy = false;
  let done = false;
  const timer = setInterval(() => {
    if (!limitHit && (performance.now() - started) / 1000 >= MAX_CLIP_SECONDS) { limitHit = true; onLimit(); }
    if (busy || done) return;
    busy = true;
    void invoke<number>("mic_level").then((level) => {
      if (done) return;
      levels.push(level);
      onLevel(level);
    }).catch(() => {}).finally(() => { busy = false; });
  }, TICK_MS);
  return {
    stop: async () => {
      done = true;
      clearInterval(timer);
      const seconds = (performance.now() - started) / 1000;
      const bytes = await invoke<ArrayBuffer>("mic_stop");
      const file = new File([bytes], clipFileName(new Date(), "audio/wav"), { type: "audio/wav" });
      return { file, seconds, peaks: reducePeaks(levels) };
    },
    cancel: () => {
      done = true;
      clearInterval(timer);
      lastCancel = invoke("mic_cancel").catch(() => {});
    },
  };
}

async function startReal(onLevel: (level: number) => void, onLimit: () => void, micDeviceId: string | null): Promise<ActiveRecording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    throw new Error("This computer cannot record audio here.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: micDeviceId ? { deviceId: { ideal: micDeviceId } } : true,
  });
  const mime = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const bytes = new Uint8Array(analyser.fftSize);
  const levels: number[] = [];
  const started = performance.now();
  let limitHit = false;
  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(bytes);
    const level = levelFromBytes(bytes);
    levels.push(level);
    onLevel(level);
    if (!limitHit && (performance.now() - started) / 1000 >= MAX_CLIP_SECONDS) { limitHit = true; onLimit(); }
  }, TICK_MS);

  const release = () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  };
  rec.start();

  return {
    stop: () => new Promise<RecordedClip>((resolve, reject) => {
      const seconds = (performance.now() - started) / 1000;
      rec.onstop = () => {
        release();
        const type = rec.mimeType || mime || "audio/mp4";
        const blob = new Blob(chunks, { type });
        if (blob.size === 0) { reject(new Error("The recording is empty.")); return; }
        const file = new File([blob], clipFileName(new Date(), type), { type: type.split(";")[0] });
        resolve({ file, seconds, peaks: reducePeaks(levels) });
      };
      rec.onerror = () => { release(); reject(new Error("The recording failed.")); };
      if (rec.state === "inactive") rec.onstop(new Event("stop"));
      else rec.stop();
    }),
    cancel: () => {
      rec.ondataavailable = null;
      rec.onstop = null;
      try { if (rec.state !== "inactive") rec.stop(); } catch { /* already stopped */ }
      release();
    },
  };
}

async function startDemo(onLevel: (level: number) => void, onLimit: () => void): Promise<ActiveRecording> {
  const { fakeLevel } = await import("../calls/mock");
  const levels: number[] = [];
  const started = performance.now();
  let limitHit = false;
  const timer = setInterval(() => {
    const seconds = (performance.now() - started) / 1000;
    const level = fakeLevel(performance.now() - started);
    levels.push(level);
    onLevel(level);
    if (!limitHit && seconds >= MAX_CLIP_SECONDS) { limitHit = true; onLimit(); }
  }, TICK_MS);
  return {
    stop: async () => {
      clearInterval(timer);
      const seconds = Math.max(0.5, (performance.now() - started) / 1000);
      const wav = demoToneWav(Math.min(seconds, 30));
      const file = new File([wav as BlobPart], clipFileName(new Date(), "audio/wav"), { type: "audio/wav" });
      return { file, seconds, peaks: reducePeaks(levels) };
    },
    cancel: () => clearInterval(timer),
  };
}
