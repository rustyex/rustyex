// Types of the recordings area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
// RecordingView mirrors the struct in src-tauri/src/commands/recordings.rs.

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
