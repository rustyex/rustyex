// State of the running transcription. Phase 2 wires the call audio into pushPcm.
import { api, onTranscribeEvent } from "../api";
import type { TranscribeSource, TranscriptInfo, TranscriptLine } from "../types";
import { errText } from "../util";

export type TranscribeStatus = "idle" | "loading" | "running" | "stopping";

export const transcription = $state({
  sessionId: null as string | null,
  status: "idle" as TranscribeStatus,
  lines: [] as TranscriptLine[],
  error: "",
});

let unlisten: (() => void) | null = null;

/** Starts a session. Call this only after the user gave consent in ConsentDialog. */
export async function startTranscription(title: string, roomId: string | null): Promise<void> {
  if (transcription.status !== "idle") return;
  transcription.status = "loading";
  transcription.lines = [];
  transcription.error = "";
  unlisten ??= await onTranscribeEvent((e) => {
    if (e.kind === "progress" || e.sessionId !== transcription.sessionId) return;
    if (e.kind === "ready") transcription.status = "running";
    else if (e.kind === "line") transcription.lines.push(e.line);
    else if (e.kind === "error") {
      transcription.error = e.message;
      // A failed model load ends the session. Nothing can be transcribed.
      if (transcription.status === "loading") void stopTranscription().catch(() => {});
    }
  });
  try {
    transcription.sessionId = await api.transcribeStart(title, roomId);
  } catch (e) {
    transcription.status = "idle";
    transcription.error = errText(e);
    throw e;
  }
}

/** Sends one chunk of 16 kHz mono PCM. Chunks before "ready" are kept by the worker queue. */
export function pushPcm(source: TranscribeSource, speaker: string, pcm: Int16Array) {
  const id = transcription.sessionId;
  if (!id || transcription.status === "stopping") return;
  api.transcribePush(id, source, speaker, pcm).catch(() => {});
}

/** Stops the session and saves the transcript. Returns null when nothing was said. */
export async function stopTranscription(): Promise<TranscriptInfo | null> {
  const id = transcription.sessionId;
  if (!id) return null;
  transcription.status = "stopping";
  try {
    return await api.transcribeStop(id);
  } finally {
    transcription.sessionId = null;
    transcription.status = "idle";
    unlisten?.();
    unlisten = null;
  }
}
