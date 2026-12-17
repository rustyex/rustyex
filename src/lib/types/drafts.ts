// Types of the drafts area. Mirrors the Rust views in crates/rustex-core/src/view/. Change both together.

/** A saved composer draft. The scope is a room id or the id of a thread parent message. */
export interface DraftView {
  scope: string;
  markdown: string;
  /** Milliseconds since the Unix epoch. */
  updated: number;
}
