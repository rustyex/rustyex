// Space bookmarks. A bookmark is a link that one space keeps in a bar under its header.
// The links stay on this computer. Pure logic. The state file adds storage.

export interface Bookmark { id: string; title: string; url: string }
export type BookmarkMap = Record<string, Bookmark[]>;

/** The most bookmarks one space can have. */
export const MAX_BOOKMARKS = 20;

/** Returns a clean http or https address, or null. A missing scheme becomes https. */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text;
  let u: URL;
  try { u = new URL(withScheme); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname || (!u.hostname.includes(".") && u.hostname !== "localhost")) return null;
  return u.href;
}

/** A short title from the host name. */
export function defaultTitle(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

export type Result = { ok: true; list: Bookmark[] } | { ok: false; error: string };

function check(list: Bookmark[], title: string, rawUrl: string, selfId: string | null): { ok: true; title: string; url: string } | { ok: false; error: string } {
  const url = normalizeUrl(rawUrl);
  if (!url) return { ok: false, error: "Enter a web address such as https://example.com." };
  if (list.some((b) => b.url === url && b.id !== selfId)) return { ok: false, error: "This space has that link already." };
  return { ok: true, title: title.trim().slice(0, 60) || defaultTitle(url), url };
}

export function addBookmark(list: Bookmark[], title: string, rawUrl: string, id: string): Result {
  if (list.length >= MAX_BOOKMARKS) return { ok: false, error: "A space can have " + MAX_BOOKMARKS + " bookmarks." };
  const c = check(list, title, rawUrl, null);
  if (!c.ok) return c;
  return { ok: true, list: [...list, { id, title: c.title, url: c.url }] };
}

export function updateBookmark(list: Bookmark[], id: string, title: string, rawUrl: string): Result {
  const c = check(list, title, rawUrl, id);
  if (!c.ok) return c;
  return { ok: true, list: list.map((b) => (b.id === id ? { id, title: c.title, url: c.url } : b)) };
}

export function removeBookmark(list: Bookmark[], id: string): Bookmark[] {
  return list.filter((b) => b.id !== id);
}

/** Moves a bookmark by delta places. The result stays inside the list. */
export function moveBookmark(list: Bookmark[], id: string, delta: number): Bookmark[] {
  const from = list.findIndex((b) => b.id === id);
  if (from < 0) return list;
  const to = Math.max(0, Math.min(list.length - 1, from + delta));
  if (to === from) return list;
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

/** Reads the stored text. Bad data gives an empty map and bad entries are dropped. */
export function parseBookmarks(raw: string | null): BookmarkMap {
  if (!raw) return {};
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return {}; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: BookmarkMap = {};
  for (const [roomId, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue;
    const list: Bookmark[] = [];
    for (const b of value) {
      if (!b || typeof b.id !== "string" || typeof b.title !== "string" || typeof b.url !== "string") continue;
      const url = normalizeUrl(b.url);
      if (url) list.push({ id: b.id, title: b.title, url });
    }
    if (list.length > 0) out[roomId] = list.slice(0, MAX_BOOKMARKS);
  }
  return out;
}
