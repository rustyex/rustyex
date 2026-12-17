import { describe, expect, it } from "vitest";
import raw from "./emoji.json";
import { CATEGORIES, activeCategory, browseLayout, buildGroups, listLayout, moveCursor, pushRecent, search, visibleRange, withTone, loadRecent, loadTone, saveTone, saveRecent, type RawData } from "./model";

const groups = buildGroups(raw as RawData);
const all = groups.flat();

describe("emoji data", () => {
  it("has a group for each tab after recent", () => {
    expect(groups.length).toBe(CATEGORIES.length - 1);
    expect(all.length).toBeGreaterThan(1500);
  });
  it("applies a skin tone only where the emoji has tones", () => {
    const wave = all.find((e) => e.char === "👋")!;
    expect(withTone(wave, 0)).toBe("👋");
    expect(withTone(wave, 3)).toBe("👋🏽");
    const fire = all.find((e) => e.char === "🔥")!;
    expect(withTone(fire, 3)).toBe("🔥");
  });
});

describe("search", () => {
  it("matches names and keywords", () => {
    expect(search(all, "fire").some((e) => e.char === "🔥")).toBe(true);
    expect(search(all, "hello").some((e) => e.char === "👋")).toBe(true);
  });
  it("needs every word", () => {
    const r = search(all, "waving hand");
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.hay.includes("waving") && e.hay.includes("hand"))).toBe(true);
  });
  it("puts the exact name first", () => {
    expect(search(all, "fire")[0].char).toBe("🔥");
  });
  it("puts name matches first", () => {
    const r = search(all, "heart");
    expect(r[0].name.toLowerCase()).toContain("heart");
  });
  it("returns nothing for an empty query", () => {
    expect(search(all, "  ")).toEqual([]);
  });
});

describe("recent", () => {
  it("keeps 24 and moves a repeat to the front", () => {
    let l: string[] = [];
    for (let i = 0; i < 30; i++) l = pushRecent(l, "e" + i);
    expect(l.length).toBe(24);
    expect(l[0]).toBe("e29");
    l = pushRecent(l, "e10");
    expect(l[0]).toBe("e10");
    expect(l.filter((x) => x === "e10").length).toBe(1);
  });
  it("saves and loads through a store", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveRecent(["a", "b"], store);
    expect(loadRecent(store)).toEqual(["a", "b"]);
    saveTone(4, store);
    expect(loadTone(store)).toBe(4);
    m.set("rustyex.emoji.tone", "9");
    expect(loadTone(store)).toBe(0);
    expect(loadRecent(null)).toEqual([]);
  });
});

describe("layout", () => {
  const recent = [all[0], all[1]];
  const lay = browseLayout(groups, recent);
  it("has a section top for each category", () => {
    expect(lay.tops.every((t) => t !== null)).toBe(true);
    expect(lay.tops[0]).toBe(0);
  });
  it("lists every emoji once", () => {
    expect(lay.flat.length).toBe(all.length + recent.length);
  });
  it("shows a note for empty recent", () => {
    const l = browseLayout(groups, []);
    expect(l.rows[1].kind).toBe("note");
  });
  it("renders a small window", () => {
    const [a, b] = visibleRange(lay.rows, 0, 300);
    expect(a).toBe(0);
    expect(b - a).toBeLessThan(20);
    const [c] = visibleRange(lay.rows, lay.height - 100, 300);
    expect(c).toBeGreaterThan(100);
  });
  it("finds the active category", () => {
    expect(activeCategory(lay, 0)).toBe(0);
    expect(activeCategory(lay, lay.tops[3]!)).toBe(3);
    expect(activeCategory(lay, lay.tops[3]! - 5)).toBe(2);
  });
  it("lays out a search list without heads", () => {
    const l = listLayout(all.slice(0, 20), "None");
    expect(l.rows.every((r) => r.kind === "items")).toBe(true);
    expect(l.rowOf[19]).toBe(2);
  });
});

describe("cursor", () => {
  it("moves in the grid and stops at the edges", () => {
    expect(moveCursor(0, "ArrowLeft", 20)).toBe(0);
    expect(moveCursor(0, "ArrowRight", 20)).toBe(1);
    expect(moveCursor(0, "ArrowDown", 20)).toBe(9);
    expect(moveCursor(10, "ArrowUp", 20)).toBe(1);
    expect(moveCursor(15, "ArrowDown", 20)).toBe(19);
    expect(moveCursor(19, "ArrowRight", 20)).toBe(19);
  });
});
