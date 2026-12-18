import { describe, expect, it } from "vitest";
import {
  BUILTIN_SOUNDS, DEFAULT_SOUND, focusActive, focusEnd, focusLine, focusRooms, isVip, isVipRoom, roomInFocus,
  soundLabel, spaceSound, toggledVips, vipList, withSpaceSound, type AttentionSettings,
} from "./attention";

const s: AttentionSettings = { vips: { boss: "Boss", ada: "Ada" }, focusEnabled: true, focusFolders: ["Work"] };
const room = (folder: string | null, isDirect = false, personId: string | null = null) => ({ folder, isDirect, personId });

describe("VIP people", () => {
  it("knows who is VIP", () => {
    expect(isVip(s, "boss")).toBe(true);
    expect(isVip(s, "other")).toBe(false);
    expect(isVip(s, null)).toBe(false);
    expect(isVip({}, "boss")).toBe(false);
    expect(isVip(s, "toString")).toBe(false);
  });
  it("lists VIPs sorted by name", () => {
    expect(vipList(s).map((v) => v.name)).toEqual(["Ada", "Boss"]);
  });
  it("toggles without changing the input", () => {
    const added = toggledVips(s, "new", "New");
    expect(added.new).toBe("New");
    expect(s.vips!.new).toBeUndefined();
    expect(toggledVips({ vips: added }, "new", "New")).toEqual(s.vips);
  });
  it("marks a direct room with a VIP", () => {
    expect(isVipRoom(s, room(null, true, "boss"))).toBe(true);
    expect(isVipRoom(s, room(null, false, "boss"))).toBe(false);
    expect(isVipRoom(s, room(null, true, "x"))).toBe(false);
  });
});

describe("focus mode", () => {
  it("is off without the switch and ends at its end time", () => {
    expect(focusActive({}, 0)).toBe(false);
    expect(focusActive(s, 5)).toBe(true);
    expect(focusActive({ ...s, focusUntil: 10 }, 9)).toBe(true);
    expect(focusActive({ ...s, focusUntil: 10 }, 10)).toBe(false);
  });
  it("keeps chosen folders and direct rooms of VIPs", () => {
    expect(roomInFocus(s, room("Work"))).toBe(true);
    expect(roomInFocus(s, room("Home"))).toBe(false);
    expect(roomInFocus(s, room(null))).toBe(false);
    expect(roomInFocus(s, room(null, true, "boss"))).toBe(true);
    expect(roomInFocus(s, room(null, false, "boss"))).toBe(false);
    expect(roomInFocus({ ...s, focusVips: false }, room(null, true, "boss"))).toBe(false);
  });
  it("filters the list only while active", () => {
    const rooms = [room("Work"), room("Home"), room(null, true, "ada")];
    expect(focusRooms(rooms, s, 0)).toEqual([rooms[0], rooms[2]]);
    expect(focusRooms(rooms, { ...s, focusEnabled: false }, 0)).toEqual(rooms);
    expect(focusRooms(rooms, { ...s, focusUntil: 5 }, 6)).toEqual(rooms);
  });
  it("computes end times", () => {
    expect(focusEnd(null, 100)).toBeNull();
    expect(focusEnd(30, 1000)).toBe(1000 + 30 * 60_000);
    const noon = new Date(2026, 0, 5, 12, 0).getTime();
    const end = new Date(focusEnd("today", noon)!);
    expect([end.getDate(), end.getHours(), end.getMinutes()]).toEqual([5, 23, 59]);
    const late = new Date(2026, 0, 5, 23, 59, 30).getTime();
    expect(focusEnd("today", late)!).toBeGreaterThan(late);
  });
  it("words the banner", () => {
    expect(focusLine({}, 0, String)).toBe("Focus mode is on.");
    expect(focusLine({ focusUntil: 7 }, 0, (ms) => "t" + ms)).toBe("Focus mode is on until t7.");
  });
});

describe("space sounds", () => {
  it("reads and sets the sound of a space", () => {
    expect(spaceSound({}, "r1")).toBe(DEFAULT_SOUND);
    const next = withSpaceSound({}, "r1", "system:Glass");
    expect(spaceSound({ spaceSounds: next }, "r1")).toBe("system:Glass");
    expect(withSpaceSound({ spaceSounds: next }, "r1", DEFAULT_SOUND)).toEqual({});
    expect(withSpaceSound({ spaceSounds: next }, "r2", "none")).toEqual({ r1: "system:Glass", r2: "none" });
  });
  it("names sounds", () => {
    expect(soundLabel("none")).toBe("No sound");
    expect(soundLabel("system:Glass")).toBe("Glass");
    expect(soundLabel(BUILTIN_SOUNDS[0].id)).toBe("Chime");
    expect(soundLabel("default")).toBe("Default");
    expect(soundLabel("builtin:gone")).toBe("Default");
  });
});
