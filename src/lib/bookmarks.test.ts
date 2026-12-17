import { describe, expect, it } from "vitest";
import { addBookmark, defaultTitle, MAX_BOOKMARKS, moveBookmark, normalizeUrl, parseBookmarks, removeBookmark, updateBookmark, type Bookmark } from "./bookmarks";

const b = (id: string, url = "https://example.com/" + id): Bookmark => ({ id, title: id, url });

describe("normalizeUrl", () => {
  it("adds https", () => expect(normalizeUrl("example.com/docs")).toBe("https://example.com/docs"));
  it("keeps http", () => expect(normalizeUrl("http://example.com")).toBe("http://example.com/"));
  it("rejects other schemes and junk", () => {
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("file:///etc/passwd")).toBeNull();
    expect(normalizeUrl("ftp://example.com")).toBeNull();
    expect(normalizeUrl("two words.com")).toBeNull();
    expect(normalizeUrl("nodot")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });
  it("allows localhost", () => expect(normalizeUrl("localhost:3000")).toBe("https://localhost:3000/"));
});

describe("list changes", () => {
  it("uses the host as the default title", () => {
    const r = addBookmark([], "", "https://www.example.com/a", "1");
    expect(r.ok && r.list[0].title).toBe("example.com");
    expect(defaultTitle("https://www.example.com")).toBe("example.com");
  });
  it("rejects a bad address and a duplicate", () => {
    expect(addBookmark([], "x", "nope", "1").ok).toBe(false);
    expect(addBookmark([b("a")], "x", "https://example.com/a", "2").ok).toBe(false);
  });
  it("limits the list", () => {
    const full = Array.from({ length: MAX_BOOKMARKS }, (_, i) => b("i" + i));
    expect(addBookmark(full, "x", "https://new.example.com", "n").ok).toBe(false);
  });
  it("edits one and keeps its place", () => {
    const r = updateBookmark([b("a"), b("b")], "a", "New", "example.org");
    expect(r.ok && r.list.map((x) => x.title + " " + x.url)).toEqual(["New https://example.org/", "b https://example.com/b"]);
  });
  it("lets an edit keep its own address", () => {
    expect(updateBookmark([b("a")], "a", "Renamed", "https://example.com/a").ok).toBe(true);
  });
  it("removes and moves", () => {
    const l = [b("a"), b("b"), b("c")];
    expect(removeBookmark(l, "b").map((x) => x.id)).toEqual(["a", "c"]);
    expect(moveBookmark(l, "c", -1).map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(moveBookmark(l, "a", -1)).toBe(l);
    expect(moveBookmark(l, "a", 5).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});

describe("parseBookmarks", () => {
  it("reads good data and drops bad entries", () => {
    const raw = JSON.stringify({ r1: [b("a"), { id: 1 }, { id: "x", title: "t", url: "javascript:1" }], r2: "no" });
    expect(Object.keys(parseBookmarks(raw))).toEqual(["r1"]);
    expect(parseBookmarks(raw).r1).toHaveLength(1);
  });
  it("survives bad text", () => {
    expect(parseBookmarks("{")).toEqual({});
    expect(parseBookmarks(null)).toEqual({});
    expect(parseBookmarks("[]")).toEqual({});
  });
});
