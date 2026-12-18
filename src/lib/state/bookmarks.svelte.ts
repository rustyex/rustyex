// Space bookmarks. They stay on this computer, in local storage.
import { notify } from "./core.svelte";
import { t } from "../i18n.svelte";
import { addBookmark, moveBookmark, parseBookmarks, removeBookmark, updateBookmark, type BookmarkMap } from "../bookmarks";

const KEY = "rustyex.bookmarks";

function read(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export const bookmarks = $state<{
  byRoom: BookmarkMap;
  /** Spaces where the user opened the bar to add the first link. */
  open: Record<string, boolean>;
  /** The open form. id is null for a new bookmark. */
  form: { roomId: string; id: string | null } | null;
}>({ byRoom: parseBookmarks(read()), open: {}, form: null });

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(bookmarks.byRoom)); } catch { /* ignore */ }
}

export const bookmarksOf = (roomId: string) => bookmarks.byRoom[roomId] ?? [];

/** The bar shows when the space has links or the user opened it. */
export const barVisible = (roomId: string) => bookmarksOf(roomId).length > 0 || !!bookmarks.open[roomId];

export function toggleBar(roomId: string) {
  if (bookmarksOf(roomId).length > 0) return;
  bookmarks.open[roomId] = !bookmarks.open[roomId];
}

function put(roomId: string, list: ReturnType<typeof bookmarksOf>) {
  const next = { ...bookmarks.byRoom };
  if (list.length > 0) next[roomId] = list;
  else delete next[roomId];
  bookmarks.byRoom = next;
  save();
}

/** Returns an error text, or null. */
export function saveBookmark(roomId: string, id: string | null, title: string, url: string): string | null {
  const list = bookmarksOf(roomId);
  const r = id ? updateBookmark(list, id, title, url) : addBookmark(list, title, url, "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
  if (!r.ok) return r.error;
  put(roomId, r.list);
  return null;
}

export function deleteBookmark(roomId: string, id: string) {
  const before = bookmarksOf(roomId);
  const gone = before.find((b) => b.id === id);
  put(roomId, removeBookmark(before, id));
  if (gone) notify(t("notice.bookmarks.removed", { title: gone.title }), { label: t("common.undo"), run: () => put(roomId, before) });
}

export function moveBookmarkBy(roomId: string, id: string, delta: number) {
  put(roomId, moveBookmark(bookmarksOf(roomId), id, delta));
}
