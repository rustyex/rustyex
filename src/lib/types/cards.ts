// Types of the cards area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
// CardView is defined in src-tauri/src/commands/cards.rs.

/** One adaptive card of a message. `card` is the raw card JSON from the attachment. */
export interface CardView {
  messageId: string;
  card: Record<string, unknown>;
}
