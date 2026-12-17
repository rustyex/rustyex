import { describe, expect, it } from "vitest";
import { addTyper, pruneTypers, removeTyper, TYPING_MS, typerNames, typingText } from "./typing";

describe("typing", () => {
  it("lists a typer for 10 seconds", () => {
    const m = addTyper({}, "r1", "p1", "Ana Li", 1000);
    expect(typerNames(m, "r1", 1000 + TYPING_MS - 1)).toEqual(["Ana Li"]);
    expect(typerNames(m, "r1", 1000 + TYPING_MS)).toEqual([]);
    expect(typerNames(m, "r2", 1000)).toEqual([]);
  });
  it("renews the time on a new frame", () => {
    let m = addTyper({}, "r1", "p1", "Ana", 0);
    m = addTyper(m, "r1", "p1", "Ana", 8000);
    expect(typerNames(m, "r1", 15000)).toEqual(["Ana"]);
  });
  it("removes one typer", () => {
    let m = addTyper({}, "r1", "p1", "Ana", 0);
    m = addTyper(m, "r1", "p2", "Bo", 1);
    expect(typerNames(removeTyper(m, "r1", "p1"), "r1", 2)).toEqual(["Bo"]);
    expect(removeTyper(m, "r1", "zz")).toBe(m);
  });
  it("prunes old entries and keeps the map when nothing expired", () => {
    const m = addTyper({}, "r1", "p1", "Ana", 0);
    expect(pruneTypers(m, 5000)).toBe(m);
    expect(pruneTypers(m, TYPING_MS)).toEqual({});
  });
  it("words the line", () => {
    expect(typingText([])).toBe("");
    expect(typingText(["Ana Li"])).toBe("Ana is typing");
    expect(typingText(["Ana", "Bo Do"])).toBe("Ana and Bo are typing");
    expect(typingText(["A", "B", "C"])).toBe("Several people are typing");
  });
});
