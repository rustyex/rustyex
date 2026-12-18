import { describe, expect, it } from "vitest";
import { acceleratorFromEvent, hotkeyLabel, hotkeySymbols, keyName } from "./hotkey";

const ev = (code: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key: "", code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods,
});

describe("keyName", () => {
  it("maps letters, digits, function keys and names", () => {
    expect(keyName("KeyK")).toBe("K");
    expect(keyName("Digit4")).toBe("4");
    expect(keyName("F12")).toBe("F12");
    expect(keyName("ArrowUp")).toBe("Up");
    expect(keyName("Space")).toBe("Space");
  });
  it("skips modifiers and unknown keys", () => {
    expect(keyName("MetaLeft")).toBeNull();
    expect(keyName("ShiftRight")).toBeNull();
    expect(keyName("MediaPlay")).toBeNull();
  });
});

describe("acceleratorFromEvent", () => {
  it("builds a chord in a fixed order", () => {
    expect(acceleratorFromEvent(ev("Space", { metaKey: true, shiftKey: true }))).toBe("Command+Shift+Space");
    expect(acceleratorFromEvent(ev("KeyJ", { ctrlKey: true, altKey: true }))).toBe("Control+Alt+J");
  });
  it("needs a modifier other than Shift", () => {
    expect(acceleratorFromEvent(ev("KeyK"))).toBeNull();
    expect(acceleratorFromEvent(ev("KeyK", { shiftKey: true }))).toBeNull();
  });
  it("waits for a key after the modifiers", () => {
    expect(acceleratorFromEvent(ev("MetaLeft", { metaKey: true }))).toBeNull();
  });
});

describe("hotkeyLabel", () => {
  it("shortens names", () => {
    expect(hotkeyLabel("CommandOrControl+Shift+Space")).toBe("Cmd+Shift+Space");
    expect(hotkeyLabel("Control+Alt+J")).toBe("Ctrl+Alt+J");
  });
  it("says Off for an empty value", () => {
    expect(hotkeyLabel("")).toBe("Off");
    expect(hotkeyLabel(undefined)).toBe("Off");
  });
});

describe("hotkeySymbols", () => {
  it("writes Mac symbols in a fixed order", () => {
    expect(hotkeySymbols("CommandOrControl+Shift+Space")).toBe("⇧⌘Space");
    expect(hotkeySymbols("Command+Control+Alt+Shift+K")).toBe("⌃⌥⇧⌘K");
    expect(hotkeySymbols("Alt+Up")).toBe("⌥↑");
  });
  it("is empty when off", () => {
    expect(hotkeySymbols("")).toBe("");
    expect(hotkeySymbols(undefined)).toBe("");
  });
});

describe("hotkey text off macOS", () => {
  it("shows Ctrl for CommandOrControl", () => {
    expect(hotkeySymbols("CommandOrControl+Shift+Space", "linux")).toBe("Ctrl+Shift+Space");
    expect(hotkeySymbols("Command+Alt+K", "windows")).toBe("Super+Alt+K");
    expect(hotkeyLabel("CommandOrControl+Shift+Space", "linux")).toBe("Ctrl+Shift+Space");
    expect(hotkeyLabel("", "linux")).toBe("Off");
    expect(hotkeySymbols("CommandOrControl+Shift+Space", "macos")).toBe("⇧⌘Space");
  });
  it("records the Meta key as Super", () => {
    expect(acceleratorFromEvent(ev("KeyK", { metaKey: true }), "linux")).toBe("Super+K");
    expect(acceleratorFromEvent(ev("KeyK", { ctrlKey: true, shiftKey: true }), "linux")).toBe("Control+Shift+K");
  });
});

describe("German key names", () => {
  it("shows Leertaste for Space in German", async () => {
    const { keyText } = await import("./hotkey");
    expect(keyText("Space", "de")).toBe("Leertaste");
    expect(keyText("Ctrl", "de")).toBe("Strg");
    expect(keyText("Space", "en")).toBe("Space");
  });
});
