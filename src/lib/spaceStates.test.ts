import { describe, expect, it } from "vitest";
import { activeRooms, archiveRoom, archivedRooms, EMPTY_STATES, isArchived, isLowPriority, parseSpaceStates, pruneStates, quietCounts, setLowPriority, unarchiveRoom } from "./spaceStates";

const room = (id: string, lastActivity: string | null) => ({ id, lastActivity, unreadCount: 3, mentionCount: 1 });

describe("archive until new activity", () => {
  it("hides a space until it has newer activity", () => {
    const s = archiveRoom(EMPTY_STATES, room("a", "2026-01-01T10:00:00Z"));
    expect(isArchived(s, room("a", "2026-01-01T10:00:00Z"))).toBe(true);
    expect(isArchived(s, room("a", "2026-01-01T10:00:01Z"))).toBe(false);
    expect(isArchived(s, room("b", "2026-01-01T10:00:00Z"))).toBe(false);
  });
  it("archives a space without activity time", () => {
    const s = archiveRoom(EMPTY_STATES, room("a", null));
    expect(isArchived(s, room("a", null))).toBe(true);
    expect(isArchived(s, room("a", "2026-01-01T10:00:00Z"))).toBe(false);
  });
  it("unarchives", () => {
    const s = unarchiveRoom(archiveRoom(EMPTY_STATES, room("a", "x")), "a");
    expect(isArchived(s, room("a", "x"))).toBe(false);
    expect(unarchiveRoom(s, "a")).toBe(s);
  });
  it("splits rooms into active and archived", () => {
    const s = archiveRoom(EMPTY_STATES, room("a", "t1"));
    const rooms = [room("a", "t1"), room("b", "t1")];
    expect(activeRooms(s, rooms).map((r) => r.id)).toEqual(["b"]);
    expect(archivedRooms(s, rooms).map((r) => r.id)).toEqual(["a"]);
  });
});

describe("low priority", () => {
  it("toggles and shows no badge", () => {
    const s = setLowPriority(EMPTY_STATES, "a", true);
    expect(isLowPriority(s, "a")).toBe(true);
    expect(quietCounts(s, room("a", "t"))).toMatchObject({ unreadCount: 0, mentionCount: 0 });
    expect(quietCounts(s, room("b", "t")).unreadCount).toBe(3);
    expect(isLowPriority(setLowPriority(s, "a", false), "a")).toBe(false);
    expect(setLowPriority(s, "a", true)).toBe(s);
  });
});

describe("prune and parse", () => {
  it("drops unknown spaces and obsolete archive marks", () => {
    let s = archiveRoom(EMPTY_STATES, room("a", "t1"));
    s = archiveRoom(s, room("b", "t1"));
    s = setLowPriority(setLowPriority(s, "a", true), "gone", true);
    const p = pruneStates(s, [room("a", "t1"), room("b", "t2")]);
    expect(Object.keys(p.archived)).toEqual(["a"]);
    expect(p.low).toEqual(["a"]);
  });
  it("reads broken data as empty", () => {
    expect(parseSpaceStates(null)).toEqual(EMPTY_STATES);
    expect(parseSpaceStates("{")).toEqual(EMPTY_STATES);
    expect(parseSpaceStates('{"archived":{"a":"t","b":4},"low":["x",1,"x"]}')).toEqual({ archived: { a: "t" }, low: ["x"] });
  });
});
