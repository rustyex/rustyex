import { describe, expect, it } from "vitest";
import { lastCaptions, tailText } from "./captions";
import type { TranscriptLine } from "../types";

const line = (text: string, speaker = "Ana"): TranscriptLine => ({ start: 0, end: 1, speaker, source: "remote", text });

describe("lastCaptions", () => {
  it("returns the last two lines in order", () => {
    const c = lastCaptions([line("one"), line("two", "Ben"), line("three")]);
    expect(c.map((x) => x.text)).toEqual(["two", "three"]);
    expect(c.map((x) => x.speaker)).toEqual(["Ben", "Ana"]);
    expect(c.map((x) => x.key)).toEqual([1, 2]);
  });

  it("returns fewer lines when there are fewer", () => {
    expect(lastCaptions([])).toEqual([]);
    expect(lastCaptions([line("only")])).toHaveLength(1);
  });

  it("skips empty lines", () => {
    expect(lastCaptions([line("a"), line("  "), line("b")]).map((x) => x.text)).toEqual(["a", "b"]);
  });
});

describe("tailText", () => {
  it("keeps short text", () => {
    expect(tailText("  hello   world ", 50)).toBe("hello world");
  });
  it("cuts a long text at a word start", () => {
    const t = tailText("alpha beta gamma delta epsilon", 14);
    expect(t.startsWith("...")).toBe(true);
    expect(t.endsWith("epsilon")).toBe(true);
    expect(t.length).toBeLessThanOrEqual(17);
  });
});
