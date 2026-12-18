// The global shortcut. These helpers turn a key event into a Tauri accelerator and back into text.
import { OS, type Os } from "./platform";
import { i18n } from "./i18n.svelte";

/** German names of keys for display. The accelerator itself keeps the English names. */
const DE_KEYS: Record<string, string> = {
  Space: "Leertaste", Enter: "Eingabe", Backspace: "Rücktaste", Delete: "Entf", Escape: "Esc",
  Home: "Pos1", End: "Ende", PageUp: "Bild auf", PageDown: "Bild ab", Ctrl: "Strg",
};

/** The display name of a key or modifier in the app language. */
export function keyText(key: string, locale: string = i18n.locale): string {
  return locale === "de" ? (DE_KEYS[key] ?? key) : key;
}

export interface KeyEventLike {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** The default global shortcut. It matches the default in the Rust settings. */
export const DEFAULT_HOTKEY = "CommandOrControl+Shift+Space";

const MODIFIER_CODES = /^(Meta|Control|Alt|Shift)(Left|Right)$/;

const NAMED: Record<string, string> = {
  Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "Backspace", Delete: "Delete", Escape: "Escape",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
  Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Backslash: "\\", Semicolon: ";", Quote: "'", Backquote: "`", BracketLeft: "[", BracketRight: "]",
};

/** The key part of an accelerator for a KeyboardEvent code, or null for modifiers and unknown keys. */
export function keyName(code: string): string | null {
  if (MODIFIER_CODES.test(code)) return null;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1];
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code;
  return NAMED[code] ?? null;
}

/** Builds an accelerator such as "Command+Shift+Space". Returns null while the chord is incomplete.
 *  A global shortcut needs Command, Control or Alt, so that normal typing stays free.
 *  Off macOS the Meta key is the Super or Windows key. */
export function acceleratorFromEvent(e: KeyEventLike, os: Os = OS): string | null {
  const key = keyName(e.code);
  if (!key) return null;
  if (!(e.metaKey || e.ctrlKey || e.altKey)) return null;
  const parts: string[] = [];
  if (e.metaKey) parts.push(os === "macos" ? "Command" : "Super");
  if (e.ctrlKey) parts.push("Control");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
}

const SYMBOLS: Record<string, string> = {
  Enter: "↩", Tab: "⇥", Backspace: "⌫", Delete: "⌦", Escape: "⎋",
  Up: "↑", Down: "↓", Left: "←", Right: "→",
};

type Mods = { ctrl: boolean; alt: boolean; shift: boolean; cmd: boolean; superKey: boolean };

/** Splits an accelerator into modifiers and key. CommandOrControl is Cmd on macOS and Ctrl elsewhere. */
function parse(accelerator: string, os: Os): { mods: Mods; key: string } {
  const mods: Mods = { ctrl: false, alt: false, shift: false, cmd: false, superKey: false };
  let key = "";
  for (const p of accelerator.split("+")) {
    if (p === "CommandOrControl" || p === "CmdOrCtrl") { if (os === "macos") mods.cmd = true; else mods.ctrl = true; }
    else if (p === "Command" || p === "Cmd" || p === "Super" || p === "Meta") { if (os === "macos") mods.cmd = true; else mods.superKey = true; }
    else if (p === "Control" || p === "Ctrl") mods.ctrl = true;
    else if (p === "Alt" || p === "Option") mods.alt = true;
    else if (p === "Shift") mods.shift = true;
    else key = p;
  }
  return { mods, key };
}

/** Text in the order Ctrl, Super, Alt, Shift, key, for example "Ctrl+Shift+Space". */
function plainText(mods: Mods, key: string): string {
  const parts: string[] = [];
  if (mods.ctrl) parts.push(keyText("Ctrl"));
  if (mods.superKey) parts.push("Super");
  if (mods.cmd) parts.push("Cmd");
  if (mods.alt) parts.push("Alt");
  if (mods.shift) parts.push("Shift");
  parts.push(keyText(key));
  return parts.join("+");
}

/** Key symbols for a hint. macOS gets the Mac symbols, for example "⇧⌘Space", in the order Ctrl, Alt, Shift, Cmd.
 *  Linux and Windows get text such as "Ctrl+Shift+Space". An empty accelerator gives "". */
export function hotkeySymbols(accelerator: string | null | undefined, os: Os = OS): string {
  if (!accelerator?.trim()) return "";
  const { mods, key } = parse(accelerator, os);
  if (os !== "macos") return plainText(mods, key);
  return (mods.ctrl ? "⌃" : "") + (mods.alt ? "⌥" : "") + (mods.shift ? "⇧" : "") + (mods.cmd ? "⌘" : "") + (SYMBOLS[key] ?? keyText(key));
}

/** Text for the settings, for example "Cmd+Shift+Space" on macOS and "Ctrl+Shift+Space" elsewhere. An empty accelerator reads "Off". */
export function hotkeyLabel(accelerator: string | null | undefined, os: Os = OS): string {
  if (!accelerator?.trim()) return "Off";
  if (os !== "macos") { const { mods, key } = parse(accelerator, os); return plainText(mods, key); }
  return accelerator
    .split("+")
    .map((p) => (p === "Command" || p === "CommandOrControl" || p === "CmdOrCtrl" || p === "Super" ? "Cmd" : p === "Control" ? keyText("Ctrl") : p === "Alt" || p === "Option" ? "Alt" : keyText(p)))
    .join("+");
}
