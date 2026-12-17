import { describe, expect, it } from "vitest";
import { buildRows, firstUnreadId } from "./timeline";
import type { MessageView } from "./types";

function msg(id: string, isMine = false, created = "2026-12-17T10:00:00Z"): MessageView {
  return { id, isMine, created, authorId: isMine ? "me" : "other", parentId: null } as unknown as MessageView;
}

describe("firstUnreadId", () => {
  const list = [msg("a"), msg("b", true), msg("c"), msg("d"), msg("e", true)];
  it("returns null without unread messages", () => expect(firstUnreadId(list, 0)).toBeNull());
  it("skips my own messages", () => expect(firstUnreadId(list, 2)).toBe("c"));
  it("returns the oldest loaded message when the count is too large", () => expect(firstUnreadId(list, 99)).toBe("a"));
});

describe("buildRows", () => {
  const label = (iso: string) => iso.slice(0, 10);
  it("puts the new row above the first unread message", () => {
    const rows = buildRows([msg("a"), msg("b")], Infinity, label, "b");
    expect(rows.map((r) => r.kind)).toEqual(["day", "msg", "new", "msg"]);
  });
  it("puts the new row after the day divider", () => {
    const rows = buildRows([msg("a"), msg("b", false, "2026-12-18T10:00:00Z")], Infinity, label, "b");
    expect(rows.map((r) => r.kind)).toEqual(["day", "msg", "day", "new", "msg"]);
  });
  it("adds no new row without an id", () => {
    expect(buildRows([msg("a")], Infinity, label).some((r) => r.kind === "new")).toBe(false);
  });
});
