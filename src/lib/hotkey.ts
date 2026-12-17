// The global shortcut. These helpers turn a key event into a Tauri accelerator and back into text.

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
 *  A global shortcut needs Command, Control or Alt, so that normal typing stays free. */
export function acceleratorFromEvent(e: KeyEventLike): string | null {
  const key = keyName(e.code);
  if (!key) return null;
  if (!(e.metaKey || e.ctrlKey || e.altKey)) return null;
  const parts: string[] = [];
  if (e.metaKey) parts.push("Command");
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

/** Mac key symbols, for example "⇧⌘Space". Modifiers come in the macOS order Ctrl, Alt, Shift, Cmd. An empty accelerator gives "". */
export function hotkeySymbols(accelerator: string | null | undefined): string {
  if (!accelerator?.trim()) return "";
  const mods = { ctrl: false, alt: false, shift: false, cmd: false };
  let key = "";
  for (const p of accelerator.split("+")) {
    if (p === "Command" || p === "CommandOrControl" || p === "CmdOrCtrl" || p === "Cmd" || p === "Super") mods.cmd = true;
    else if (p === "Control" || p === "Ctrl") mods.ctrl = true;
    else if (p === "Alt" || p === "Option") mods.alt = true;
    else if (p === "Shift") mods.shift = true;
    else key = SYMBOLS[p] ?? p;
  }
  return (mods.ctrl ? "⌃" : "") + (mods.alt ? "⌥" : "") + (mods.shift ? "⇧" : "") + (mods.cmd ? "⌘" : "") + key;
}

/** Text for the settings, for example "Cmd+Shift+Space". An empty accelerator reads "Off". */
export function hotkeyLabel(accelerator: string | null | undefined): string {
  if (!accelerator?.trim()) return "Off";
  return accelerator
    .split("+")
    .map((p) => (p === "Command" || p === "CommandOrControl" || p === "CmdOrCtrl" || p === "Super" ? "Cmd" : p === "Control" ? "Ctrl" : p === "Alt" || p === "Option" ? "Alt" : p))
    .join("+");
}
