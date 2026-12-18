import { describe, expect, it } from "vitest";
import { placeReaders } from "./seenIndex";

const msgs = [
  { id: "a", parentId: null, created: "2026-12-18T10:00:00Z" },
  { id: "r", parentId: "a", created: "2026-12-18T10:01:00Z" },
  { id: "b", parentId: null, created: "2026-12-18T10:02:00Z" },
  { id: "c", parentId: null, created: "2026-12-18T10:04:00Z" },
];
const at = (s: string) => Date.parse(s);

describe("placeReaders", () => {
  it("uses the message id when it is loaded", () => {
    const idx = placeReaders(msgs, [{ personId: "p", lastSeenId: "b", lastSeenAt: null }]);
    expect(idx.get("b")?.map((s) => s.personId)).toEqual(["p"]);
  });
  it("falls back to the date for a reply or an unknown id", () => {
    const idx = placeReaders(msgs, [
      { personId: "p", lastSeenId: "r", lastSeenAt: at("2026-12-18T10:03:00Z") },
      { personId: "q", lastSeenId: "zzz", lastSeenAt: at("2026-12-18T11:00:00Z") },
    ]);
    expect(idx.get("b")?.map((s) => s.personId)).toEqual(["p"]);
    expect(idx.get("c")?.map((s) => s.personId)).toEqual(["q"]);
  });
  it("skips a reader who read before the loaded page", () => {
    const idx = placeReaders(msgs, [{ personId: "p", lastSeenId: null, lastSeenAt: at("2026-12-18T09:00:00Z") }]);
    expect(idx.size).toBe(0);
  });
});
