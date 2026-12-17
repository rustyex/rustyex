// Commands of the recordings area. The mock in ../mock/recordings.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { RecordingView, WebexSummaryResult, WebexTranscriptList } from "../types";

export const recordingsApi = {
  /** Recordings between two ISO times, newest first. Rejects with the Webex message, for example on a missing scope. */
  recordings: (from: string, to: string) => invoke<RecordingView[]>("recordings", { from, to }),
  /** Opens the stream page of a recording in the browser. */
  recordingPlay: (id: string) => invoke<void>("recording_play", { id }),
  /** Downloads a recording into the Downloads folder and returns the saved path. */
  recordingDownload: (id: string) => invoke<string>("recording_download", { id }),
  /** Transcripts that Webex made between two ISO times. A missing scope gives an empty list and a hint. */
  webexTranscripts: (from: string, to: string) => invoke<WebexTranscriptList>("webex_transcripts", { from, to }),
  /** The plain text of a Webex transcript. */
  webexTranscriptRead: (id: string) => invoke<string>("webex_transcript_read", { id }),
  /** The AI summary of a meeting instance. A missing scope gives no summary and a hint. */
  webexSummary: (meetingId: string) => invoke<WebexSummaryResult>("webex_summary", { meetingId }),
};

export type RecordingsApi = typeof recordingsApi;
