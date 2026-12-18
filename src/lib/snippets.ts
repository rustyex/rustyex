// Composer snippets. A semicolon in the composer starts a snippet search.
// Placeholders are {date}, {time}, {clipboard} and {name}. Snippets stay on this computer. Pure logic.
import { t as tr } from "./i18n.svelte";

export interface Snippet {
  id: string;
  /** Short name that the search matches. Lower case letters, digits, dash and underscore. */
  trigger: string;
  text: string;
}

export const MAX_SNIPPETS = 100;
export const MAX_TRIGGER = 24;
export const MAX_TEXT = 2000;
export const PLACEHOLDERS = ["{date}", "{time}", "{clipboard}", "{name}"] as const;

/** Lower case, only letters, digits, dash and underscore. */
export function cleanTrigger(s: string): string {
  return s.toLowerCase().replace(/^;+/, "").replace(/[^a-z0-9_-]/g, "").slice(0, MAX_TRIGGER);
}

/** Returns an error text, or null when the snippet is fine. */
export function checkSnippet(list: Snippet[], draft: { id: string; trigger: string; text: string }): string | null {
  const t = cleanTrigger(draft.trigger);
  if (!t) return tr("logic.snip.err.trigger");
  if (!draft.text.trim()) return tr("logic.snip.err.text");
  if (draft.text.length > MAX_TEXT) return tr("logic.snip.err.long", { max: MAX_TEXT });
  if (list.some((s) => s.trigger === t && s.id !== draft.id)) return tr("logic.snip.err.duplicate");
  if (!list.some((s) => s.id === draft.id) && list.length >= MAX_SNIPPETS) return tr("logic.snip.err.full", { max: MAX_SNIPPETS });
  return null;
}

/** Adds a snippet or replaces the one with the same id. */
export function upsertSnippet(list: Snippet[], draft: Snippet): Snippet[] {
  const next = { id: draft.id, trigger: cleanTrigger(draft.trigger), text: draft.text };
  return list.some((s) => s.id === draft.id) ? list.map((s) => (s.id === draft.id ? next : s)) : [...list, next];
}

export const removeSnippet = (list: Snippet[], id: string): Snippet[] => list.filter((s) => s.id !== id);

/** The search that the caret is in. It starts with a semicolon at the start of the text or after a space. */
export function snippetQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s);([a-zA-Z0-9_-]{0,24})$/.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: caret - m[2].length - 1, query: m[2].toLowerCase() };
}

/** Snippets for a query. Names that start with it come first, then names and texts that contain it. */
export function searchSnippets(list: Snippet[], query: string, limit = 6): Snippet[] {
  const q = query.toLowerCase();
  if (!q) return [...list].sort((a, b) => a.trigger.localeCompare(b.trigger)).slice(0, limit);
  const starts = list.filter((s) => s.trigger.startsWith(q));
  const rest = list.filter((s) => !s.trigger.startsWith(q) && (s.trigger.includes(q) || s.text.toLowerCase().includes(q)));
  const byName = (a: Snippet, b: Snippet) => a.trigger.localeCompare(b.trigger);
  return [...starts.sort(byName), ...rest.sort(byName)].slice(0, limit);
}

export interface SnippetValues { date: string; time: string; clipboard: string; name: string }

const pad = (n: number) => String(n).padStart(2, "0");

/** Date as 2026-12-31 and time as 14:05, or 2:05 PM with hour12. {name} falls back to "there". */
export function snippetValues(now: Date, clipboard: string, name: string | null, hour12 = false): SnippetValues {
  const date = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
  const h = now.getHours();
  const time = hour12 ? (h % 12 || 12) + ":" + pad(now.getMinutes()) + " " + (h < 12 ? "AM" : "PM") : pad(h) + ":" + pad(now.getMinutes());
  return { date, time, clipboard, name: name?.trim() || tr("logic.snip.there") };
}

export const usesClipboard = (text: string): boolean => text.includes("{clipboard}");

/** Replaces the placeholders. Other text in braces stays. The replaced text is not scanned again. */
export function expandSnippet(text: string, v: SnippetValues): string {
  return text.replace(/\{(date|time|clipboard|name)\}/g, (_, k: keyof SnippetValues) => v[k]);
}

/** First name of a person. */
export const firstName = (full: string | null | undefined): string => (full ?? "").trim().split(/\s+/)[0] ?? "";

/** Reads the stored text. Broken data gives an empty list. */
export function parseSnippets(raw: string | null): Snippet[] | null {
  if (raw === null) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const out: Snippet[] = [];
  for (const x of data) {
    if (!x || typeof x !== "object") continue;
    const s = x as Record<string, unknown>;
    if (typeof s.id !== "string" || typeof s.trigger !== "string" || typeof s.text !== "string") continue;
    const trigger = cleanTrigger(s.trigger);
    if (!trigger || !s.text.trim() || out.some((o) => o.trigger === trigger)) continue;
    out.push({ id: s.id, trigger, text: s.text.slice(0, MAX_TEXT) });
  }
  return out.slice(0, MAX_SNIPPETS);
}
