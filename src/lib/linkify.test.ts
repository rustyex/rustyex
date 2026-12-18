import { describe, expect, it } from "vitest";
import { splitLinks } from "./linkify";

const links = (s: string) => splitLinks(s).filter((p) => p.href).map((p) => p.href);

describe("splitLinks", () => {
  it("finds http, https and www addresses", () => {
    expect(links("see https://a.com/x and www.b.de or http://c.org")).toEqual(["https://a.com/x", "https://www.b.de", "http://c.org"]);
  });
  it("drops sentence punctuation at the end", () => {
    expect(links("Look at https://a.com/page.")).toEqual(["https://a.com/page"]);
    expect(links("(https://a.com/x)")).toEqual(["https://a.com/x"]);
  });
  it("keeps a closing bracket that belongs to the address", () => {
    expect(links("https://en.wikipedia.org/wiki/Rust_(language)")).toEqual(["https://en.wikipedia.org/wiki/Rust_(language)"]);
  });
  it("keeps the text around the address", () => {
    expect(splitLinks("a https://x.io b").map((p) => p.text).join("")).toBe("a https://x.io b");
  });
});
