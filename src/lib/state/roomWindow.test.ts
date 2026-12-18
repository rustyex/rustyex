import { describe, expect, it } from "vitest";
import { flattenSections, offsetsOf, visibleRange, DEFAULT_HEIGHTS, type ListItem } from "./roomWindow";
import type { Section } from "./sections.svelte";
import type { RoomView } from "../types";

const room = (id: string): RoomView => ({
  id, title: id, isDirect: false, teamId: null, teamName: null, lastActivity: null, unreadCount: 0, pinned: false, muted: false, folder: null, avatar: null,
  lastMessage: null, lastAuthor: null, mentionCount: 0, isLocked: false, description: null, threadUnread: 0, personId: null, personEmail: null, creatorId: null,
});

const sections: Section[] = [
  { key: "pinned", title: "Pinned", groups: [{ title: "", rooms: [room("a"), room("b")] }], count: 2 },
  { key: "folders", title: "Folders", groups: [{ title: "Empty", rooms: [] }, { title: "Work", rooms: [room("c")] }], count: 1 },
  { key: "chats", title: "Chats", groups: [{ title: "", rooms: [room("d")] }], count: 1 },
];

describe("flattenSections", () => {
  it("lists heads, titled groups and rooms in order", () => {
    const items = flattenSections(sections, {});
    expect(items.map((i) => i.key)).toEqual(["h:pinned", "r:pinned:a", "r:pinned:b", "h:folders", "g:folders:Empty", "g:folders:Work", "r:folders:c", "h:chats", "r:chats:d"]);
  });

  it("keeps only the head of a collapsed section", () => {
    const items = flattenSections(sections, { folders: true });
    expect(items.map((i) => i.key)).toEqual(["h:pinned", "r:pinned:a", "r:pinned:b", "h:folders", "h:chats", "r:chats:d"]);
    expect(items.find((i) => i.key === "h:folders")).toMatchObject({ open: false });
  });

  it("gives every item a unique key", () => {
    const items = flattenSections(sections, {});
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });
});

describe("offsets and range", () => {
  const many: ListItem[] = flattenSections([{ key: "chats", title: "Chats", groups: [{ title: "", rooms: Array.from({ length: 2000 }, (_, i) => room("r" + i)) }], count: 2000 }], {});
  const h = (i: ListItem) => DEFAULT_HEIGHTS[i.kind];
  const offs = offsetsOf(many, h);

  it("sums the heights", () => {
    expect(offs).toHaveLength(2002);
    expect(offs[1]).toBe(DEFAULT_HEIGHTS.head);
    expect(offs[2001]).toBe(DEFAULT_HEIGHTS.head + 2000 * DEFAULT_HEIGHTS.room);
  });

  it("renders only the items near the view", () => {
    const r = visibleRange(offs, 0, 900, 300);
    expect(r.start).toBe(0);
    expect(r.end).toBeLessThan(30);
    expect(offs[r.end]).toBeGreaterThanOrEqual(1200);
  });

  it("follows the scroll position", () => {
    const top = offs[1001];
    const r = visibleRange(offs, top, 600, 0);
    expect(r.start).toBe(1001);
    expect(r.end).toBe(1001 + 11);
  });

  it("stops at the end of the list", () => {
    const r = visibleRange(offs, offs[2001] + 5000, 900, 300);
    expect(r.end).toBe(2001);
    expect(r.start).toBeLessThan(r.end);
  });

  it("fills the view when the scroll position is past the end of a shorter list", () => {
    const short = offs.slice(0, 12);
    const r = visibleRange(short, 50_000, 300, 0);
    expect(r.end).toBe(11);
    expect(r.end - r.start).toBeGreaterThan(1);
  });

  it("handles an empty list", () => {
    expect(visibleRange(offsetsOf([], h), 0, 900, 300)).toEqual({ start: 0, end: 0 });
  });
});
