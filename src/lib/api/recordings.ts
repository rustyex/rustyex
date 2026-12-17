// Commands of the recordings area. The mock in ../mock/recordings.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { RecordingView } from "../types";

export const recordingsApi = {
  /** Recordings between two ISO times, newest first. Rejects with the Webex message, for example on a missing scope. */
  recordings: (from: string, to: string) => invoke<RecordingView[]>("recordings", { from, to }),
  /** Opens the stream page of a recording in the browser. */
  recordingPlay: (id: string) => invoke<void>("recording_play", { id }),
  /** Downloads a recording into the Downloads folder and returns the saved path. */
  recordingDownload: (id: string) => invoke<string>("recording_download", { id }),
};

export type RecordingsApi = typeof recordingsApi;
