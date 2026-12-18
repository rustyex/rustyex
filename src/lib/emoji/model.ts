// Pure logic of the emoji picker. The component in ../EmojiPicker.svelte only draws it.
// The data comes from emoji.json. The file is built by scripts/gen-emoji.mjs.
import type { MessageKey } from "../i18n/en";

/** One emoji. "skins" is empty or has the five tone variants, light to dark. */
export interface Emoji {
  char: string;
  name: string;
  /** Lowercase search text. Name first, then the keywords. */
  hay: string;
  skins: string[];
}

export type RawItem = [string, string, string, string[]?];
export interface RawData { groups: RawItem[][] }

export interface Category { id: string; label: string; /** Catalog key of the label. The UI shows t(labelKey). */ labelKey: MessageKey; icon: string }

/** The tabs. The first one holds the recent picks. */
export const CATEGORIES: Category[] = [
  { id: "recent", label: "Recent", labelKey: "media.cat.recent", icon: "🕘" },
  { id: "smileys", label: "Smileys and people", labelKey: "media.cat.smileys", icon: "😀" },
  { id: "animals", label: "Animals and nature", labelKey: "media.cat.animals", icon: "🐻" },
  { id: "food", label: "Food and drink", labelKey: "media.cat.food", icon: "🍔" },
  { id: "activities", label: "Activities", labelKey: "media.cat.activities", icon: "⚽" },
  { id: "travel", label: "Travel and places", labelKey: "media.cat.travel", icon: "✈️" },
  { id: "objects", label: "Objects", labelKey: "media.cat.objects", icon: "💡" },
  { id: "symbols", label: "Symbols", labelKey: "media.cat.symbols", icon: "🔣" },
  { id: "flags", label: "Flags", labelKey: "media.cat.flags", icon: "🏁" },
];

export const TONES: { id: number; label: string; labelKey: MessageKey; swatch: string }[] = [
  { id: 0, label: "Default", labelKey: "media.tone.0", swatch: "👋" },
  { id: 1, label: "Light skin tone", labelKey: "media.tone.1", swatch: "👋🏻" },
  { id: 2, label: "Medium-light skin tone", labelKey: "media.tone.2", swatch: "👋🏼" },
  { id: 3, label: "Medium skin tone", labelKey: "media.tone.3", swatch: "👋🏽" },
  { id: 4, label: "Medium-dark skin tone", labelKey: "media.tone.4", swatch: "👋🏾" },
  { id: 5, label: "Dark skin tone", labelKey: "media.tone.5", swatch: "👋🏿" },
];

export const RECENT_MAX = 24;
export const RECENT_KEY = "rustyex.emoji.recent";
export const TONE_KEY = "rustyex.emoji.tone";

/** Turns the raw data into one list of emoji for each category after "recent". */
export function buildGroups(raw: RawData): Emoji[][] {
  return raw.groups.map((g) =>
    g.map(([char, name, tags, skins]) => ({ char, name, hay: (name + " " + tags).toLowerCase(), skins: skins ?? [] })),
  );
}

/** The character to show or insert for the chosen tone. */
export function withTone(e: Emoji, tone: number): string {
  return tone >= 1 && tone <= 5 && e.skins.length === 5 ? e.skins[tone - 1] : e.char;
}

/**
 * Finds emoji for a query. Every word of the query must appear in the name or the keywords.
 * An exact name comes first, then names with a word that starts with each query word, then other name matches, then keyword matches.
 * The order of the data decides inside each part.
 */
export function search(all: Emoji[], query: string): Emoji[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const joined = words.join(" ");
  const hits: { e: Emoji; rank: number; i: number }[] = [];
  all.forEach((e, i) => {
    if (!words.every((w) => e.hay.includes(w))) return;
    const name = e.name.toLowerCase();
    const parts = name.split(/[\s:]+/);
    // 0 exact name, 1 every word starts a word of the name, 2 name contains every word, 3 keywords only.
    const rank = name === joined ? 0 : words.every((w) => parts.some((p) => p.startsWith(w))) ? 1 : words.every((w) => name.includes(w)) ? 2 : 3;
    hits.push({ e, rank, i });
  });
  hits.sort((a, b) => a.rank - b.rank || a.i - b.i);
  return hits.map((h) => h.e);
}

// ---------- recent picks and tone ----------

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** localStorage, or null where it is missing or blocked. */
export function defaultStore(): Store | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}

export function loadRecent(store: Store | null = defaultStore()): string[] {
  try {
    const v: unknown = JSON.parse(store?.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch { return []; }
}

/** Puts a pick first, drops an older copy and keeps the last 24. Returns the new list. */
export function pushRecent(list: string[], char: string): string[] {
  return [char, ...list.filter((c) => c !== char)].slice(0, RECENT_MAX);
}

export function saveRecent(list: string[], store: Store | null = defaultStore()) {
  try { store?.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* A full or blocked store only loses the list. */ }
}

export function loadTone(store: Store | null = defaultStore()): number {
  try {
    const n = Number(store?.getItem(TONE_KEY) ?? 0);
    return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
  } catch { return 0; }
}

export function saveTone(tone: number, store: Store | null = defaultStore()) {
  try { store?.setItem(TONE_KEY, String(tone)); } catch { /* Ignore. */ }
}

// ---------- rows of the grid ----------

export const COLS = 9;
export const ROW_H = 34;
export const HEAD_H = 26;

export type Row =
  | { kind: "head"; cat: number; label: string; top: number; h: number }
  | { kind: "note"; text: string; top: number; h: number }
  | { kind: "items"; items: Emoji[]; first: number; top: number; h: number };

export interface Layout {
  rows: Row[];
  /** All emoji in display order. The keyboard cursor is an index into this list. */
  flat: Emoji[];
  /** Index of the row that holds each flat item. */
  rowOf: number[];
  /** Top of the section of each category. null where the category has no head. */
  tops: (number | null)[];
  height: number;
}

interface Section { cat: number; label: string; items: Emoji[]; empty?: string }

function lay(sections: Section[], cols: number, showHeads: boolean): Layout {
  const rows: Row[] = [];
  const flat: Emoji[] = [];
  const rowOf: number[] = [];
  const tops: (number | null)[] = CATEGORIES.map(() => null);
  let top = 0;
  for (const s of sections) {
    if (showHeads) {
      tops[s.cat] = top;
      rows.push({ kind: "head", cat: s.cat, label: s.label, top, h: HEAD_H });
      top += HEAD_H;
    }
    if (s.items.length === 0 && s.empty) {
      rows.push({ kind: "note", text: s.empty, top, h: ROW_H });
      top += ROW_H;
    }
    for (let i = 0; i < s.items.length; i += cols) {
      const items = s.items.slice(i, i + cols);
      const idx = rows.length;
      rows.push({ kind: "items", items, first: flat.length, top, h: ROW_H });
      for (const it of items) { flat.push(it); rowOf.push(idx); }
      top += ROW_H;
    }
  }
  return { rows, flat, rowOf, tops, height: top };
}

/** The rows of the browse view. Every category is one section. */
export function browseLayout(groups: Emoji[][], recent: Emoji[], cols = COLS, recentEmpty = "Emoji you pick show up here."): Layout {
  const sections: Section[] = CATEGORIES.map((c, i) =>
    i === 0
      ? { cat: 0, label: c.label, items: recent, empty: recentEmpty }
      : { cat: i, label: c.label, items: groups[i - 1] ?? [] },
  );
  return lay(sections, cols, true);
}

/** The rows of a flat list, used for search results and for a fixed set of reactions. */
export function listLayout(items: Emoji[], empty: string, cols = COLS): Layout {
  return lay([{ cat: -1, label: "", items, empty }], cols, false);
}

/** The index of the first and last row that touch the window. */
export function visibleRange(rows: Row[], scrollTop: number, viewH: number, overscan = 3): [number, number] {
  if (rows.length === 0) return [0, 0];
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rows[mid].top <= scrollTop) lo = mid; else hi = mid - 1;
  }
  let end = lo;
  while (end < rows.length - 1 && rows[end + 1].top < scrollTop + viewH) end++;
  return [Math.max(0, lo - overscan), Math.min(rows.length - 1, end + overscan)];
}

/** The category whose section holds the scroll position. */
export function activeCategory(layout: Layout, scrollTop: number): number {
  let active = 0;
  layout.tops.forEach((t, i) => { if (t !== null && t <= scrollTop + 1) active = i; });
  return active;
}

/** The next cursor after an arrow key. Returns the same index at the edges. */
export function moveCursor(i: number, key: string, count: number, cols = COLS): number {
  if (count === 0) return 0;
  let n = i;
  if (key === "ArrowLeft") n = i - 1;
  else if (key === "ArrowRight") n = i + 1;
  else if (key === "ArrowUp") n = i - cols;
  else if (key === "ArrowDown") n = i + cols;
  if (n < 0 || n >= count) {
    // Down from the last row goes to the last item.
    return key === "ArrowDown" && i < count - 1 ? count - 1 : i;
  }
  return n;
}
