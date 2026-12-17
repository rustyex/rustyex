// Types of the local language model area. Mirrors crates/rustyex-llm and src-tauri/src/commands/llm.rs. Change both together.

/** The summary model on disk, with its size and license. */
export interface LlmModelStatus {
  id: string;
  label: string;
  /** True when the model file is complete. */
  present: boolean;
  sizeBytes: number;
  downloadedBytes: number;
  path: string;
  /** SPDX name of the model license. */
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

/** One cached message that goes into an unread summary. */
export interface UnreadMessageInput {
  author: string;
  /** A short time label. */
  time: string;
  text: string;
  mentionsMe: boolean;
}

/** The unread messages of one space. */
export interface UnreadSpaceInput {
  title: string;
  messages: UnreadMessageInput[];
}

export type LlmEvent =
  | { kind: "progress"; downloaded: number; total: number }
  | { kind: "stage"; jobId: string; done: number; total: number }
  | { kind: "text"; jobId: string; text: string }
  /** `saved` is the file name of the summary of a transcript. */
  | { kind: "done"; jobId: string; text: string; saved: string | null }
  | { kind: "error"; jobId: string; message: string }
  | { kind: "cancelled"; jobId: string };
