import { describe, expect, it } from "vitest";
import type { RoomView } from "../types";
import { moveInOrder, pruneOrder, roomSortOf, sortRooms, stepInOrder } from "./roomSort";

const room = (id: string, title: string, lastActivity: string | null, unreadCount = 0) =>
  ({ id, title, lastActivity, unreadCount }) as RoomView;

const rooms = [
  room("a", "bravo", "2026-01-03T00:00:00Z"),
  room("b", "Alpha", "2026-01-01T00:00:00Z", 2),
  room("c", "charlie", "2026-01-02T00:00:00Z"),
  room("d", "delta", null, 1),
];
const ids = (l: RoomView[]) => l.map((r) => r.id).join("");

describe("sortRooms", () => {
  it("sorts by recent activity", () => {
    expect(ids(sortRooms(rooms, { mode: "activity", order: [] }))).toBe("acbd");
  });
  it("puts unread rooms first and keeps the activity order inside each part", () => {
    expect(ids(sortRooms(rooms, { mode: "unread", order: [] }))).toBe("bdac");
  });
  it("sorts by name without case", () => {
    expect(ids(sortRooms(rooms, { mode: "name", order: [] }))).toBe("bacd");
  });
  it("follows the manual order and puts new rooms on top", () => {
    expect(ids(sortRooms(rooms, { mode: "manual", order: ["c", "a", "b"] }))).toBe("dcab");
  });
  it("does not change the input", () => {
    const copy = [...rooms];
    sortRooms(rooms, { mode: "name", order: [] });
    expect(rooms).toEqual(copy);
  });
});

describe("roomSortOf", () => {
  it("falls back to activity", () => {
    expect(roomSortOf({})).toEqual({ mode: "activity", order: [] });
    expect(roomSortOf({ roomSort: "weird" }).mode).toBe("activity");
    expect(roomSortOf({ roomSort: "manual", roomOrder: ["x"] })).toEqual({ mode: "manual", order: ["x"] });
  });
});

describe("moveInOrder", () => {
  it("moves a room before or after a target", () => {
    expect(moveInOrder(["a", "b", "c", "d"], ["a", "b", "c", "d"], "d", "a", false)).toEqual(["d", "a", "b", "c"]);
    expect(moveInOrder(["a", "b", "c", "d"], ["a", "b", "c", "d"], "a", "c", true)).toEqual(["b", "c", "a", "d"]);
  });
  it("keeps rooms outside the group in place", () => {
    expect(moveInOrder(["a", "x", "b", "y", "c"], ["a", "b", "c"], "c", "a", false)).toEqual(["c", "x", "a", "y", "b"]);
  });
  it("adds rooms that the order does not know on top", () => {
    expect(moveInOrder(["a", "b"], ["n", "a", "b"], "b", "n", false)).toEqual(["b", "n", "a"]);
  });
  it("ignores a move onto itself or to a room outside the group", () => {
    expect(moveInOrder(["a", "b"], ["a", "b"], "a", "a", true)).toEqual(["a", "b"]);
    expect(moveInOrder(["a", "b"], ["a", "b"], "a", "z", true)).toEqual(["a", "b"]);
  });
});

describe("stepInOrder", () => {
  it("moves one step and stops at the edges", () => {
    expect(stepInOrder(["a", "b", "c"], ["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(stepInOrder(["a", "b", "c"], ["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(stepInOrder(["a", "b", "c"], ["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(stepInOrder(["a", "b", "c"], ["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});

describe("pruneOrder", () => {
  it("drops unknown ids", () => {
    expect(pruneOrder(["a", "gone", "b"], ["a", "b", "c"])).toEqual(["a", "b"]);
  });
});
