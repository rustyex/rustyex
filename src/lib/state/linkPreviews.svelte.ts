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

/** Starts the load once per link. Returns what the cache holds now. */
export function previewOf(url: string): LinkPreview | null | "loading" | undefined {
  if (!linkPreviews.enabled) return null;
  const hit = linkPreviews.cache[url];
  if (hit !== undefined) return hit;
  linkPreviews.cache[url] = "loading";
  api.fetchLinkPreview(url)
    .then((p) => { linkPreviews.cache[url] = p; })
    .catch(() => { linkPreviews.cache[url] = null; });
  return "loading";
}

/** Forgets the cached cards. */
export function clearLinkPreviews() {
  linkPreviews.cache = {};
}
