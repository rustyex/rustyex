// Keyboard shortcuts. The resolver is pure, so unit tests can call it without a DOM.
import { OS, modDown, modName, type Os } from "./platform";

export type ActionId =
  | "palette" | "search" | "shortcuts"
  | "viewMessaging" | "viewThreads" | "viewMeetings" | "viewMentions"
  | "newSpace" | "newDirect"
  | "prevRoom" | "nextRoom" | "nextUnread"
  | "editLast" | "focusNext" | "focusPrev" | "editMessage" | "replyThread" | "quoteMessage"
  | "zoomIn" | "zoomOut" | "zoomReset" | "toggleSplit" | "toggleFocus";

/** The parts of a KeyboardEvent that the resolver reads. */
export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** What the resolver needs to know about the focus. */
export interface KeyContext {
  /** Focus is in an input, a textarea, a select or an editable element. */
  typing: boolean;
  /** The focused field is a composer without text. */
  composerEmpty: boolean;
}

export interface Binding {
  id: ActionId;
  /** Lower case key as in KeyboardEvent.key. */
  key: string;
  /** Cmd on macOS, Ctrl elsewhere. */
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
  /** Fires while typing. Plain keys and Alt keys do not, unless this is set. */
  whileTyping?: boolean;
  /** Fires only in a composer without text. */
  emptyComposerOnly?: boolean;
  group: "General" | "Navigation" | "Messages" | "View";
  label: string;
}

export const BINDINGS: Binding[] = [
  { id: "palette", key: "k", mod: true, whileTyping: true, group: "General", label: "Command palette" },
  { id: "search", key: "f", mod: true, shift: true, whileTyping: true, group: "General", label: "Search messages" },
  { id: "shortcuts", key: "/", mod: true, whileTyping: true, group: "General", label: "Keyboard shortcuts" },
  { id: "viewMessaging", key: "1", mod: true, whileTyping: true, group: "Navigation", label: "Messaging" },
  { id: "viewThreads", key: "2", mod: true, whileTyping: true, group: "Navigation", label: "Threads" },
  { id: "viewMeetings", key: "3", mod: true, whileTyping: true, group: "Navigation", label: "Meetings" },
  { id: "viewMentions", key: "4", mod: true, whileTyping: true, group: "Navigation", label: "Mentions" },
  { id: "newSpace", key: "n", mod: true, whileTyping: true, group: "Navigation", label: "Create a space" },
  { id: "newDirect", key: "n", mod: true, shift: true, whileTyping: true, group: "Navigation", label: "Message a person" },
  { id: "prevRoom", key: "arrowup", alt: true, whileTyping: true, group: "Navigation", label: "Previous space" },
  { id: "nextRoom", key: "arrowdown", alt: true, whileTyping: true, group: "Navigation", label: "Next space" },
  { id: "nextUnread", key: "a", mod: true, shift: true, whileTyping: true, group: "Navigation", label: "Next unread space" },
  { id: "editLast", key: "arrowup", emptyComposerOnly: true, group: "Messages", label: "Edit my last message" },
  { id: "focusNext", key: "j", group: "Messages", label: "Focus the next message" },
  { id: "focusPrev", key: "k", group: "Messages", label: "Focus the previous message" },
  { id: "editMessage", key: "e", group: "Messages", label: "Edit the focused message" },
  { id: "replyThread", key: "r", group: "Messages", label: "Reply in thread" },
  { id: "quoteMessage", key: "q", group: "Messages", label: "Quote the focused message" },
  { id: "toggleSplit", key: "\\", mod: true, whileTyping: true, group: "View", label: "Split view" },
  { id: "toggleFocus", key: "m", mod: true, shift: true, whileTyping: true, group: "View", label: "Focus mode" },
  { id: "zoomIn", key: "+", mod: true, whileTyping: true, group: "View", label: "Zoom in" },
  { id: "zoomOut", key: "-", mod: true, whileTyping: true, group: "View", label: "Zoom out" },
  { id: "zoomReset", key: "0", mod: true, whileTyping: true, group: "View", label: "Reset zoom" },
];

/** Keys that the layout produces for the same chord. Cmd+Plus often reports "=" or "+". */
function norm(key: string): string {
  const k = key.toLowerCase();
  return k === "=" ? "+" : k === "_" ? "-" : k;
}

/** Returns the action for a key event, or null. Cmd+H, Cmd+Q and other OS chords never match.
 *  The main modifier is Cmd on macOS and Ctrl on Linux and Windows. */
export function resolveKey(e: KeyLike, ctx: KeyContext, bindings: Binding[] = BINDINGS, os: Os = OS): ActionId | null {
  // Off macOS the Meta key is the Super or Windows key. Its chords belong to the desktop.
  if (os !== "macos" && e.metaKey) return null;
  const mod = modDown(e, os);
  const key = norm(e.key);
  const isPlus = key === "+";
  for (const b of bindings) {
    if (b.key !== key) continue;
    if (!!b.mod !== mod) continue;
    if (!!b.alt !== e.altKey) continue;
    // Plus needs Shift on many layouts, so ignore Shift for the two zoom keys.
    if (!(isPlus || key === "-") && !!b.shift !== e.shiftKey) continue;
    if (b.emptyComposerOnly) { if (!ctx.typing || !ctx.composerEmpty || e.shiftKey) continue; return b.id; }
    if (ctx.typing && !b.whileTyping) continue;
    return b.id;
  }
  return null;
}

/** Text for a chord, for example "Cmd+Shift+N" on macOS and "Ctrl+Shift+N" elsewhere. */
export function chordLabel(b: Binding, os: Os = OS): string {
  const keyName: Record<string, string> = { arrowup: "Up", arrowdown: "Down", "/": "/", "+": "Plus", "-": "Minus" };
  const parts: string[] = [];
  if (b.mod) parts.push(modName(os));
  if (b.alt) parts.push("Alt");
  if (b.shift) parts.push("Shift");
  parts.push(keyName[b.key] ?? b.key.toUpperCase());
  return parts.join("+");
}

export const MIN_FONT = 12;
export const MAX_FONT = 20;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;

export const clampFont = (n: number) => Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(n)));
/** Steps of 10 percent. Rounds to avoid float drift. */
export const clampZoom = (z: number) => Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) * 10) / 10;
