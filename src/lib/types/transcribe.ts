// Types of the transcribe area. Mirrors crates/rustyex-transcribe and src-tauri/src/commands/transcribe.rs. Change both together.

/** "me" is the local microphone. "remote" is the audio of the other participants. */
export type TranscribeSource = "me" | "remote";

export interface ModelStatus {
  id: string;
  label: string;
  /** True when every model file is on disk. */
  present: boolean;
  sizeBytes: number;
  downloadedBytes: number;
  path: string;
}

/** One transcribed segment. Times are seconds since the session start. */
export interface TranscriptLine {
  start: number;
  end: number;
  speaker: string;
  source: TranscribeSource;
  text: string;
}

/** A saved transcript. `name` is the file name that the commands take. */
export interface TranscriptInfo {
  name: string;
  title: string;
  /** ISO time of the start. */
  started: string;
  /** The space of the meeting, when known. Share uses it. */
  roomId: string | null;
  lines: number;
  durationSeconds: number;
  sizeBytes: number;
  path: string;
}

/** One match of a transcript search. `line` counts transcript lines from 0. */
export interface TranscriptHit {
  name: string;
  title: string;
  started: string;
  roomId: string | null;
  line: number;
  /** Clock time of the line as HH:MM:SS. */
  time: string;
  speaker: string;
  snippet: string;
}

export type TranscribeEvent =
  | { kind: "progress"; downloaded: number; total: number }
  | { kind: "ready"; sessionId: string }
  | { kind: "line"; sessionId: string; line: TranscriptLine }
  | { kind: "error"; sessionId: string; message: string };
