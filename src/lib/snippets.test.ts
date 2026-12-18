import { describe, expect, it } from "vitest";
import { checkSnippet, cleanTrigger, expandSnippet, firstName, parseSnippets, searchSnippets, snippetQuery, snippetValues, upsertSnippet, usesClipboard, type Snippet } from "./snippets";

const list: Snippet[] = [
  { id: "1", trigger: "thanks", text: "Thank you {name}." },
  { id: "2", trigger: "ooo", text: "I am out of office on {date}." },
  { id: "3", trigger: "th", text: "Thursday works" },
];

describe("snippetQuery", () => {
  it("finds a semicolon at the start or after a space", () => {
    expect(snippetQuery(";th", 3)).toEqual({ start: 0, query: "th" });
    expect(snippetQuery("Hi ;Th", 6)).toEqual({ start: 3, query: "th" });
    expect(snippetQuery("Hi ;", 4)).toEqual({ start: 3, query: "" });
  });
  it("ignores a semicolon inside a word or a finished query", () => {
    expect(snippetQuery("a;b", 3)).toBeNull();
    expect(snippetQuery(";th ", 4)).toBeNull();
    expect(snippetQuery("no semicolon", 12)).toBeNull();
  });
  it("reads up to the caret", () => {
    expect(snippetQuery(";thanks later", 3)).toEqual({ start: 0, query: "th" });
  });
});

describe("searchSnippets", () => {
  it("ranks names that start with the query first", () => {
    expect(searchSnippets(list, "th").map((s) => s.trigger)).toEqual(["th", "thanks"]);
  });
  it("matches inside the text", () => {
    expect(searchSnippets(list, "office").map((s) => s.trigger)).toEqual(["ooo"]);
  });
  it("lists all for an empty query and respects the limit", () => {
    expect(searchSnippets(list, "").map((s) => s.trigger)).toEqual(["ooo", "th", "thanks"]);
    expect(searchSnippets(list, "", 2)).toHaveLength(2);
  });
});

describe("expandSnippet", () => {
  const now = new Date(2026, 11, 5, 14, 5);
  it("fills the four placeholders", () => {
    const v = snippetValues(now, "copied", "Ada Lovelace");
    expect(expandSnippet("{date} {time} {clipboard} {name}", v)).toBe("2026-12-05 14:05 copied Ada Lovelace");
  });
  it("uses a 12 hour clock on request", () => {
    expect(snippetValues(now, "", null, true).time).toBe("2:05 PM");
    expect(snippetValues(new Date(2026, 0, 1, 0, 7), "", null, true).time).toBe("12:07 AM");
  });
  it("falls back to there and keeps unknown braces", () => {
    const v = snippetValues(now, "", "  ");
    expect(expandSnippet("Hi {name} {other}", v)).toBe("Hi there {other}");
  });
  it("does not scan the replaced text again", () => {
    const v = snippetValues(now, "{date}", "x");
    expect(expandSnippet("{clipboard}", v)).toBe("{date}");
  });
  it("detects the clipboard placeholder", () => {
    expect(usesClipboard("a {clipboard}")).toBe(true);
    expect(usesClipboard("a {date}")).toBe(false);
  });
  it("takes the first name", () => {
    expect(firstName("Ada Lovelace")).toBe("Ada");
    expect(firstName(null)).toBe("");
  });
});

describe("managing snippets", () => {
  it("cleans a name", () => {
    expect(cleanTrigger(";My Name!")).toBe("myname");
  });
  it("checks a draft", () => {
    expect(checkSnippet(list, { id: "x", trigger: "", text: "a" })).toMatch(/short name/);
    expect(checkSnippet(list, { id: "x", trigger: "ok", text: " " })).toMatch(/text/);
    expect(checkSnippet(list, { id: "x", trigger: "OOO", text: "a" })).toMatch(/Another/);
    expect(checkSnippet(list, { id: "2", trigger: "ooo", text: "a" })).toBeNull();
  });
  it("adds and replaces", () => {
    expect(upsertSnippet(list, { id: "4", trigger: "New", text: "n" }).map((s) => s.trigger)).toEqual(["thanks", "ooo", "th", "new"]);
    expect(upsertSnippet(list, { id: "2", trigger: "away", text: "n" })[1].trigger).toBe("away");
  });
  it("parses stored text", () => {
    expect(parseSnippets(null)).toBeNull();
    expect(parseSnippets("{")).toEqual([]);
    expect(parseSnippets(JSON.stringify([...list, { id: "9", trigger: "ooo", text: "dup" }, { id: 5 }]))).toHaveLength(3);
  });
});
