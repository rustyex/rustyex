// Types of the recordings area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
// RecordingView mirrors the struct in src-tauri/src/commands/recordings.rs.

/** A transcript that Webex made for an ended meeting. Mirrors src-tauri/src/commands/webex_notes.rs. */
export interface WebexTranscriptView {
  id: string;
  /** The meeting instance. A summary needs it. */
  meetingId: string | null;
  scheduledMeetingId: string | null;
  seriesId: string | null;
  title: string;
  /** ISO time of the start. Empty when Webex sends none. */
  started: string;
  durationSeconds: number | null;
}

/** The transcripts of a range. `hint` is set when the token lacks the optional scope. */
export interface WebexTranscriptList {
  items: WebexTranscriptView[];
  hint: string | null;
}

export interface WebexSummaryView {
  text: string;
  actionItems: string[];
}

/** `summary` is null when Webex has none. `hint` is set when the token lacks the optional scope. */
export interface WebexSummaryResult {
  summary: WebexSummaryView | null;
  hint: string | null;
}

export interface RecordingView {
  id: string;
  title: string;
  /** ISO time of the recording. Empty when Webex sends none. */
  created: string;
  durationSeconds: number | null;
  sizeBytes: number | null;
  /** "MP4" or "MP3" when Webex sends it. */
  format: string | null;
  hasPlayback: boolean;
}
