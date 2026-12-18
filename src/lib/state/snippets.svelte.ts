// Composer snippets. They stay on this computer, in local storage.
import { isTauri } from "../api";
import { t } from "../i18n.svelte";
import { hour12 } from "../timefmt.svelte";
import { MOCK_SNIPPETS } from "../mock/snippets";
import { checkSnippet, expandSnippet, firstName, MAX_SNIPPETS, parseSnippets, removeSnippet, snippetValues, upsertSnippet, usesClipboard, type Snippet } from "../snippets";
import type { RoomView } from "../types";
import { notify } from "./core.svelte";

const KEY = "rustyex.snippets";

function read(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

// Demo mode starts with examples. A real run starts empty.
export const snippets = $state<{ list: Snippet[] }>({ list: parseSnippets(read()) ?? (isTauri ? [] : MOCK_SNIPPETS) });

function put(list: Snippet[]) {
  snippets.list = list;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

export const newSnippetId = (): string => "sn" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
export { MAX_SNIPPETS };

/** Saves a snippet. Returns an error text, or null on success. */
export function saveSnippet(draft: Snippet): string | null {
  const err = checkSnippet(snippets.list, draft);
  if (err) return err;
  put(upsertSnippet(snippets.list, draft));
  return null;
}

export function deleteSnippet(id: string) {
  put(removeSnippet(snippets.list, id));
}

async function readClipboard(): Promise<string> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    notify(t("notice.snippets.clipboardFail"));
    return "";
  }
}

/** The text of a snippet with its placeholders filled. {name} is the first name in a direct space. */
export async function resolveSnippet(s: Snippet, room: Pick<RoomView, "isDirect" | "title"> | undefined, now = new Date()): Promise<string> {
  const clip = usesClipboard(s.text) ? await readClipboard() : "";
  const name = room?.isDirect ? firstName(room.title) : null;
  return expandSnippet(s.text, snippetValues(now, clip, name, hour12()));
}
