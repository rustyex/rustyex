// Types of the events area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
import type { MessageView } from "./messages";

export type CoreEvent =
  | { kind: "roomsChanged" }
  /** The outbox changed. The UI loads the list again. */
  | { kind: "outboxChanged" }
  | { kind: "messageAdded"; message: MessageView }
  | { kind: "messageUpdated"; message: MessageView }
  | { kind: "messageRemoved"; messageId: string; roomId: string }
  | { kind: "connectionChanged"; status: "online" | "connecting" | "offline" }
  | { kind: "syncError"; error: string }
  /** I read a space in rustyex. The bridge sends messageId to Webex as last seen. */
  | { kind: "readMarkerChanged"; roomId: string; messageId: string }
  /** Another client of mine read a space. The bridge reads the new marker from Webex. */
  | { kind: "readMarkerMoved"; roomId: string; messageId: string }
  /** Someone else types in a space. The line under the message list shows the name for 10 seconds. */
  | { kind: "typing"; roomId: string; personId: string; name: string }
  /** An OAuth refresh made a new access token. The call SDK gets it. */
  | { kind: "tokenRefreshed" }
  /** The background refresh keeps failing. A banner offers Log in again. A later tokenRefreshed clears it. */
  | { kind: "refreshFailed" }
  /** The refresh token ended. The user logs in again. */
  | { kind: "sessionEnded" }
  /** The user clicked a notification. The UI opens the space and highlights the message. */
  | { kind: "openMessage"; roomId: string; messageId: string }
  /** The user focused the window within 10 seconds of a meeting reminder. The UI joins the meeting. */
  | { kind: "joinMeeting"; title: string; webLink: string };

