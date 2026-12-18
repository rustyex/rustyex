import { describe, expect, it } from "vitest";
import { BINDINGS, chordLabel, clampZoom, resolveKey } from "./keymap";

const ev = (key: string, o: Partial<Record<"metaKey" | "ctrlKey" | "altKey" | "shiftKey", boolean>> = {}) => ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o });
const idle = { typing: false, composerEmpty: false };
const typing = { typing: true, composerEmpty: false };

describe("resolveKey", () => {
  it("resolves Cmd chords", () => {
    expect(resolveKey(ev("/", { metaKey: true }), idle)).toBe("shortcuts");
    expect(resolveKey(ev("3", { metaKey: true }), idle)).toBe("viewMeetings");
    expect(resolveKey(ev("n", { metaKey: true }), idle)).toBe("newSpace");
    expect(resolveKey(ev("N", { metaKey: true, shiftKey: true }), idle)).toBe("newDirect");
    expect(resolveKey(ev("A", { metaKey: true, shiftKey: true }), idle)).toBe("nextUnread");
  });
  it("keeps Cmd chords active while typing", () => {
    expect(resolveKey(ev("1", { metaKey: true }), typing)).toBe("viewMessaging");
  });
  it("blocks plain keys while typing", () => {
    expect(resolveKey(ev("j"), typing)).toBeNull();
    expect(resolveKey(ev("e"), typing)).toBeNull();
    expect(resolveKey(ev("j"), idle)).toBe("focusNext");
  });
  it("edits the last message with Up in an empty composer only", () => {
    expect(resolveKey(ev("ArrowUp"), { typing: true, composerEmpty: true })).toBe("editLast");
    expect(resolveKey(ev("ArrowUp"), typing)).toBeNull();
    expect(resolveKey(ev("ArrowUp"), idle)).toBeNull();
  });
  it("toggles the split view with Cmd+Backslash", () => {
    expect(resolveKey(ev("\\", { metaKey: true }), typing)).toBe("toggleSplit");
    expect(resolveKey(ev("M", { metaKey: true, shiftKey: true }), typing)).toBe("toggleFocus");
    expect(resolveKey(ev("m", { metaKey: true }), typing)).toBeNull();
    expect(resolveKey(ev("\\"), idle)).toBeNull();
  });
  it("maps zoom keys on any layout", () => {
    expect(resolveKey(ev("+", { metaKey: true, shiftKey: true }), idle)).toBe("zoomIn");
    expect(resolveKey(ev("=", { metaKey: true }), idle)).toBe("zoomIn");
    expect(resolveKey(ev("-", { metaKey: true }), idle)).toBe("zoomOut");
    expect(resolveKey(ev("0", { metaKey: true }), idle)).toBe("zoomReset");
  });
  it("leaves OS chords alone", () => {
    expect(resolveKey(ev("h", { metaKey: true }), idle)).toBeNull();
    expect(resolveKey(ev("q", { metaKey: true }), idle)).toBeNull();
  });
  it("clamps zoom", () => {
    expect(clampZoom(0.1)).toBe(0.5);
    expect(clampZoom(1.1 + 0.1)).toBe(1.2);
    expect(clampZoom(9)).toBe(2);
  });
});

describe("Linux and Windows chords", () => {
  it("take Ctrl and ignore the Super key", () => {
    expect(resolveKey(ev("k", { ctrlKey: true }), idle, BINDINGS, "linux")).toBe("palette");
    expect(resolveKey(ev("k", { metaKey: true }), idle, BINDINGS, "linux")).toBeNull();
    expect(resolveKey(ev("F", { ctrlKey: true, shiftKey: true }), typing, BINDINGS, "windows")).toBe("search");
    expect(resolveKey(ev("k", { metaKey: true }), idle, BINDINGS, "macos")).toBe("palette");
  });
  it("show Ctrl in the labels", () => {
    const search = BINDINGS.find((b) => b.id === "search")!;
    expect(chordLabel(search, "linux")).toBe("Ctrl+Shift+F");
    expect(chordLabel(search, "macos")).toBe("Cmd+Shift+F");
  });
});
