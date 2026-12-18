// Types of the reactions area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** One reaction of one person. A person that Webex does not name has an id that starts with "unknown:". */
export interface ReactionView { emoji: string; personId: string; /** Milliseconds since the Unix epoch. */ created: number }

/** All reactions of one emoji on one message. */
export interface ReactionSummary { messageId: string; emoji: string; count: number; /** People who reacted, without unnamed ones. */ personIds: string[]; /** Reaction times in the order of personIds. Zero means unknown. */ times: number[]; mine: boolean }

/** The newest message that one person read in a space. */
export interface SeenView { personId: string; lastSeenId: string | null; /** Milliseconds since the Unix epoch. */ lastSeenAt: number | null }
