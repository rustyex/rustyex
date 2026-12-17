// Types of the read area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** A read marker that Webex reports for me in one space. */
export interface ServerReadMarker {
  roomId: string;
  /** Id of the last message that I saw. Can be null or point to a deleted message. */
  lastSeenId: string | null;
  /** RFC 3339 time of the last seen message. */
  lastSeenDate: string | null;
}
