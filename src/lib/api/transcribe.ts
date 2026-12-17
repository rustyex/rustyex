// Commands of the transcribe area. The mock in ../mock/transcribe.ts has the same shape.
// Audio and text stay on this computer. Only transcriptShare sends a saved file to a space.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ModelStatus, TranscribeEvent, TranscribeSource, TranscriptHit, TranscriptInfo } from "../types";
import { pcmToBase64 } from "../transcribe/pcm";
import { mockOnTranscribeEvent } from "../mock/transcribe";
import { isTauri } from "./tauri";

export const transcribeApi = {
  /** Whether the speech model is on disk, and its size and folder. */
  transcribeModelStatus: () => invoke<ModelStatus>("transcribe_model_status"),
  /** Downloads the speech model. Progress comes as "progress" events. */
  transcribeModelDownload: () => invoke<ModelStatus>("transcribe_model_download"),
  /** Stops a running model download. */
  transcribeModelCancel: () => invoke<void>("transcribe_model_cancel"),
  /** Starts a session and returns its id. A "ready" or "error" event follows when the model has loaded. */
  transcribeStart: (title: string, roomId: string | null) => invoke<string>("transcribe_start", { title, roomId }),
  /** Adds a chunk of 16 kHz mono signed 16-bit PCM. */
  transcribePush: (sessionId: string, source: TranscribeSource, speaker: string, pcm: Int16Array) =>
    invoke<void>("transcribe_push", { sessionId, source, speaker, pcmBase64: pcmToBase64(pcm) }),
  /** Stops the session and saves the transcript. Null when nothing was said. */
  transcribeStop: (sessionId: string) => invoke<TranscriptInfo | null>("transcribe_stop", { sessionId }),
  /** Saved transcripts, newest first. */
  transcripts: () => invoke<TranscriptInfo[]>("transcripts"),
  /** The Markdown text of a saved transcript. */
  transcriptRead: (name: string) => invoke<string>("transcript_read", { name }),
  /** Shows the file in Finder. */
  transcriptReveal: (name: string) => invoke<void>("transcript_reveal", { name }),
  /** Searches the saved transcripts. Every word of the query must be in the line. */
  transcriptSearch: (query: string, roomId: string | null = null) => invoke<TranscriptHit[]>("transcript_search", { query, roomId }),
  /** Sends the file to a space. Without roomId it goes to the space saved with the transcript. */
  transcriptShare: (name: string, roomId: string | null = null) => invoke<void>("transcript_share", { name, roomId }),
};

export type TranscribeApi = typeof transcribeApi;

/** Listens to model download progress and session events. */
export function onTranscribeEvent(handler: (e: TranscribeEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return mockOnTranscribeEvent(handler);
  return listen<TranscribeEvent>("transcribe-event", (e) => handler(e.payload));
}
