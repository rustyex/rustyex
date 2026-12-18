import { describe, expect, it } from "vitest";
import type { MessageView } from "../types";
import { REWRITE_PRESETS, SUMMARY_RANGES, languageLabel, languageName, rangeSpace, targetLanguage, threadSpace, translationKey } from "./assistLogic";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const msg = (id: string, minutesAgo: number, text: string, author = "Ana"): MessageView =>
  ({ id, created: new Date(NOW - minutesAgo * 60_000).toISOString(), text, authorName: author, mentionsMe: false }) as MessageView;
const label = (iso: string) => iso.slice(11, 16);
const plain = (t: string, max: number) => t.slice(0, max);
const range = (id: string) => SUMMARY_RANGES.find((r) => r.id === id)!;

describe("rangeSpace", () => {
  const ms = [msg("a", 5, "new"), msg("b", 90, "hour+"), msg("c", 60 * 30, "day+"), msg("d", 60 * 24 * 10, "old"), msg("e", 2, "  ")];

  it("keeps the messages of the range, oldest first, without empty text", () => {
    const hour = rangeSpace("Team", ms, range("hour"), NOW, label, plain);
    expect(hour?.messages.map((m) => m.text)).toEqual(["new"]);
    const day = rangeSpace("Team", ms, range("day"), NOW, label, plain);
    expect(day?.messages.map((m) => m.text)).toEqual(["hour+", "new"]);
    const week = rangeSpace("Team", ms, range("week"), NOW, label, plain);
    expect(week?.messages.map((m) => m.text)).toEqual(["day+", "hour+", "new"]);
    expect(week?.title).toBe("Team");
  });

  it("returns null when nothing is in the range", () => {
    expect(rangeSpace("Team", [msg("d", 60 * 24 * 10, "old")], range("week"), NOW, label, plain)).toBeNull();
    expect(rangeSpace("Team", [], range("hour"), NOW, label, plain)).toBeNull();
  });

  it("keeps only the newest messages when there are many", () => {
    const many = Array.from({ length: 400 }, (_, i) => msg("m" + i, 400 - i, "text " + i));
    const s = rangeSpace("Team", many, range("day"), NOW, label, plain)!;
    expect(s.messages.length).toBe(150);
    expect(s.messages[149].text).toBe("text 399");
  });
});

describe("threadSpace", () => {
  it("puts the parent first and sorts the replies", () => {
    const s = threadSpace("Team", msg("p", 30, "question", "Ben"), [msg("r2", 5, "second"), msg("r1", 10, "first")], label, plain)!;
    expect(s.messages.map((m) => m.text)).toEqual(["question", "first", "second"]);
    expect(s.messages[0].author).toBe("Ben");
  });
  it("is null for a thread without text", () => {
    expect(threadSpace("T", msg("p", 1, " "), [], label, plain)).toBeNull();
  });
});

describe("translation helpers", () => {
  it("builds one cache key per message and language", () => {
    expect(translationKey("m1", "German")).toBe("m1|german");
    expect(translationKey("m1", "German")).not.toBe(translationKey("m1", "French"));
  });
  it("names languages in English", () => {
    expect(languageName("de-DE")).toBe("German");
    expect(languageName("en")).toBe("English");
    expect(languageName("fr_CH")).toBe("French");
  });

  it("shows a picker language in the UI language", () => {
    expect(languageLabel("German", "de")).toBe("Deutsch");
    expect(languageLabel("French", "de-AT")).toBe("Französisch");
    expect(languageLabel("German", "en")).toBe("German");
    expect(languageLabel("Klingon", "de")).toBe("Klingon");
  });
  it("lets a saved choice win over the UI language", () => {
    expect(targetLanguage("Spanish", "de-DE")).toBe("Spanish");
    expect(targetLanguage("auto", "de-DE")).toBe("German");
    expect(targetLanguage(null, "")).toBe("English");
  });
});

describe("presets", () => {
  it("has the four rewrite presets", () => {
    expect(REWRITE_PRESETS.map((p) => p.id)).toEqual(["spelling", "shorter", "formal", "friendly"]);
  });
});
