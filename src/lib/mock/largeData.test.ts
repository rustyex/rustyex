import { describe, expect, it } from "vitest";
import { largeHistory, largePeople, largeRequested, largeRooms } from "./largeData";

describe("large demo account", () => {
  it("needs demo and large=1", () => {
    expect(largeRequested("?demo&large=1")).toBe(true);
    expect(largeRequested("?demo")).toBe(false);
    expect(largeRequested("?large=1")).toBe(false);
  });

  it("makes people with unique ids and names", () => {
    const people = largePeople(300);
    expect(people).toHaveLength(300);
    expect(new Set(people.map((p) => p.id)).size).toBe(300);
    expect(new Set(people.map((p) => p.displayName)).size).toBe(300);
  });

  it("makes rooms with direct spaces, teams and folders", () => {
    const people = largePeople(300);
    const rooms = largeRooms(2000, people, Date.UTC(2026, 0, 1), "me");
    expect(rooms).toHaveLength(2000);
    expect(new Set(rooms.map((r) => r.id)).size).toBe(2000);
    const direct = rooms.filter((r) => r.isDirect);
    expect(direct.length).toBeGreaterThan(300 - 1);
    expect(direct.every((r) => r.personId)).toBe(true);
    expect(rooms.some((r) => r.teamId)).toBe(true);
    expect(rooms.some((r) => r.folder)).toBe(true);
    // Newest first.
    expect(rooms[0].lastActivity! > rooms[1999].lastActivity!).toBe(true);
  });

  it("makes a long history, oldest first, that ends at the given time", () => {
    const end = Date.UTC(2026, 0, 1);
    const list = largeHistory("r-x", 5000, [{ id: "a", name: "A" }, { id: "b", name: "B" }], ["one", "two"], end, "me");
    expect(list).toHaveLength(5000);
    expect(Date.parse(list[4999].created)).toBe(end);
    for (let i = 1; i < list.length; i++) expect(list[i].created >= list[i - 1].created).toBe(true);
    expect(new Set(list.map((m) => m.id)).size).toBe(5000);
  });
});
