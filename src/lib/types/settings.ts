// Types of the settings area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

export interface Settings {
  theme: string;
  /** Color theme: "copper", "soft", "midnight", "catppuccin", "neon", "aurora", "sunset" or "graphite". */
  palette: string;
  density: "comfortable" | "compact" | string; sendOnEnter: boolean; oauthClientId: string | null;
  /** Optional OAuth client secret. The env var RUSTYEX_OAUTH_SECRET wins when it is set. */
  oauthClientSecret?: string | null;
  /** Extended Webex features through the read bridge. On by default. */
  bridge: boolean;
  /** Show desktop notifications for new messages in rooms that are not muted. */
  notifications: boolean;
  /** Join meetings and calls inside rustyex. When false, every entry point opens the browser. */
  inAppCalls: boolean;
  /** Also show thread replies in the main timeline. */
  showThreadReplies: boolean;
  /** Messages of one author closer together than this many minutes share one header. 0 means always. */
  groupMinutes: number;
  /** Optional OAuth scopes that the login asks for, for example "meeting:transcripts_read". Missing means none. */
  oauthOptionalScopes?: string[];
  /** Seconds that a new text message waits in the outbox so that the user can undo. 0 turns it off. Missing means 5. */
  undoSendSeconds?: number;
  /** Clock format. "system" follows the OS locale. "12h" or "24h" force one. */
  timeFormat: "system" | "12h" | "24h" | string;
  /** Last devices. null or missing means the system default. */
  micDeviceId: string | null;
  cameraDeviceId: string | null;
  speakerDeviceId: string | null;
  /** Base text size in px and webview zoom factor. Used by the text size setting. */
  fontSize: number;
  zoom: number;
  /** Video background in calls. "none", "blur", "image:<id>" for a built-in image, or "custom". */
  videoBackground?: string;
  /** GIPHY API key for the GIF tab of the emoji picker. Empty or missing turns the tab off. */
  giphyApiKey?: string | null;
  /** Space in the second pane of the split view. null or missing means the split view is closed. */
  splitRoomId?: string | null;
  /** Width share of the first pane in the split view, from 0.25 to 0.75. */
  splitRatio?: number;
  /** Quiet hours. They mute notifications and sounds like Do not disturb. Missing means off. */
  quietHoursEnabled?: boolean;
  /** Days with quiet hours. 0 is Sunday and 6 is Saturday. */
  quietDays?: number[];
  /** Start and end as "HH:MM" in local time. An overnight range belongs to the day on which it starts. */
  quietStart?: string;
  quietEnd?: string;
  /** System wide shortcut as a Tauri accelerator. Empty turns it off. Missing means the default. */
  globalHotkey?: string;
  /** Closing the window hides it and the app keeps running in the menu bar. Missing means on. */
  keepRunning?: boolean;
  /** Sort of the room list. Missing means "activity". */
  roomSort?: "activity" | "unread" | "name" | "manual" | string;
  /** Room ids in the order that the user set by drag and drop. Used by the sort "manual". */
  roomOrder?: string[];
  /** Translucent window material behind the sidebar. macOS only. Missing means off. */
  windowVibrancy?: boolean;
  /** Use the accent color of the system. Missing means off. */
  systemAccent?: boolean;
  /** Solid surfaces instead of glass. The system setting Reduce transparency does the same. Missing means off. */
  reduceTransparency?: boolean;
  /** The MCP server for AI agents. Missing means off. */
  mcpEnabled?: boolean;
  /** Port of the MCP server on 127.0.0.1. Missing means the default. */
  mcpPort?: number;
  /** Mode per MCP tool. A missing tool uses its default. */
  mcpTools?: Record<string, string>;
  /** VIP people. The key is the person id and the value is the display name. Missing means none. */
  vips?: Record<string, string>;
  /** VIP messages get through Do not disturb and quiet hours. Missing means on. */
  vipThroughQuiet?: boolean;
  /** Focus mode. While on, the room list, the badge, the tray count and notifications show only the chosen folders and VIPs. */
  focusEnabled?: boolean;
  focusFolders?: string[];
  /** Focus mode also keeps direct spaces with VIP people and their messages. Missing means on. */
  focusVips?: boolean;
  /** End of focus mode in ms since the epoch. null or missing means no end. */
  focusUntil?: number | null;
  /** Notification sound per space. "default", "none", "system:<name>" or "builtin:<id>". A missing space uses the default. */
  spaceSounds?: Record<string, string>;
  /** Plays a ringback tone while an outgoing direct call rings. Missing means on. */
  callRingback?: boolean;
  /** Shows an incoming call in a small window at the bottom right of the screen. Missing means on. */
  incomingWindow?: boolean;
}
