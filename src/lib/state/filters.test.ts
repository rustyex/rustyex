import { describe, expect, it } from "vitest";
import type { RoomView } from "../types";
import { allFolders, checkFolderName, cleanName, isDefaultCriteria, parseFilters, parseFolders, roomMatches, roomsInFolder, sameCriteria, suggestName } from "./filters";

const room = (o: Partial<RoomView>) => ({ id: "r", title: "Room", isDirect: false, teamName: null, folder: null, unreadCount: 0, mentionCount: 0, ...o }) as RoomView;

describe("roomMatches", () => {
  it("applies chip, folder and query together", () => {
    const r = room({ title: "Acme rollout", folder: "Customers", unreadCount: 2 });
    expect(roomMatches(r, { chip: "unread", folder: "Customers", query: "acme" })).toBe(true);
    expect(roomMatches(r, { chip: "direct", folder: null, query: "" })).toBe(false);
    expect(roomMatches(r, { chip: "all", folder: "Other", query: "" })).toBe(false);
    expect(roomMatches(r, { chip: "all", folder: null, query: "zzz" })).toBe(false);
  });
  it("matches mentions", () => {
    expect(roomMatches(room({ mentionCount: 1 }), { chip: "mentions", folder: null, query: "" })).toBe(true);
    expect(roomMatches(room({}), { chip: "mentions", folder: null, query: "" })).toBe(false);
  });
});

describe("criteria", () => {
  it("detects the default and equal criteria", () => {
    expect(isDefaultCriteria({ chip: "all", folder: null, query: "  " })).toBe(true);
    expect(isDefaultCriteria({ chip: "unread", folder: null, query: "" })).toBe(false);
    expect(sameCriteria({ chip: "all", folder: null, query: "Ab" }, { chip: "all", folder: null, query: " ab" })).toBe(true);
    expect(sameCriteria({ chip: "all", folder: "A", query: "" }, { chip: "all", folder: null, query: "" })).toBe(false);
  });
  it("suggests a name", () => {
    expect(suggestName({ chip: "unread", folder: "Customers", query: "" })).toBe("Unread Customers");
    expect(suggestName({ chip: "all", folder: null, query: "api" })).toBe('"api"');
  });
});

describe("names", () => {
  it("rejects empty and taken filter names", () => {
    expect(cleanName("  ", [])).toBeNull();
    expect(cleanName("Work", ["work"])).toBeNull();
    expect(cleanName("  My   list ", [])).toBe("My list");
    expect(cleanName("work", ["Work"], "Work")).toBe("work");
  });
  it("checks folder names", () => {
    expect(checkFolderName("", [])).toMatchObject({ ok: false });
    expect(checkFolderName("a", ["A"])).toMatchObject({ ok: false });
    expect(checkFolderName("a", ["A"], "A")).toEqual({ ok: true, name: "a" });
    expect(checkFolderName(" New  one ", ["A"])).toEqual({ ok: true, name: "New one" });
  });
});

describe("storage", () => {
  it("drops broken filters", () => {
    expect(parseFilters(null)).toEqual([]);
    expect(parseFilters("{")).toEqual([]);
    const f = parseFilters(JSON.stringify([{ id: "1", name: "A", chip: "bad", folder: "", query: 3 }, { id: 2 }, null]));
    expect(f).toEqual([{ id: "1", name: "A", chip: "all", folder: null, query: "" }]);
  });
  it("reads folders", () => {
    expect(parseFolders(JSON.stringify(["b", "b", "", 4, "a"]))).toEqual(["b", "a"]);
    expect(parseFolders("x")).toEqual([]);
  });
  it("merges folder names", () => {
    const rooms = [room({ id: "1", folder: "B" }), room({ id: "2", folder: "B" }), room({ id: "3" })];
    expect(allFolders(rooms, ["A", "B"])).toEqual(["A", "B"]);
    expect(roomsInFolder(rooms, "B")).toEqual(["1", "2"]);
  });
});
