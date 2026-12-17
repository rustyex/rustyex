// Link previews. They are off until the user turns them on. The page loads in Rust.
// Results stay in memory for this session. A failed link is not tried again.
import { api } from "../api";
import type { LinkPreview } from "../linkPreview";

const KEY = "rustyex.linkPreviews";

function read(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export const linkPreviews = $state<{ enabled: boolean; cache: Record<string, LinkPreview | null | "loading"> }>({ enabled: read(), cache: {} });

export function setLinkPreviews(on: boolean) {
  linkPreviews.enabled = on;
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* ignore */ }
}

/** What the cache holds for a link. It starts no load and changes no state, so a derived value can call it. */
export function previewOf(url: string): LinkPreview | null | "loading" | undefined {
  if (!linkPreviews.enabled) return null;
  return linkPreviews.cache[url];
}

/** Starts the load once per link. Call it from an effect, not from a derived value. */
export function requestPreview(url: string) {
  if (!linkPreviews.enabled || linkPreviews.cache[url] !== undefined) return;
  linkPreviews.cache[url] = "loading";
  api.fetchLinkPreview(url)
    .then((p) => { linkPreviews.cache[url] = p; })
    .catch(() => { linkPreviews.cache[url] = null; });
}

/** Forgets the cached cards. */
export function clearLinkPreviews() {
  linkPreviews.cache = {};
}
