// Link previews. Pure helpers. The fetch itself runs in Rust.

export interface LinkPreview {
  url: string;
  site: string;
  title: string | null;
  description: string | null;
  /** A data URL, so the page never sees a request from the webview. */
  image: string | null;
}

/** True for a host name or address on this computer or on a local network. Rust checks it again. */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan") || h.endsWith(".home") || h.endsWith(".corp") || h.endsWith(".intranet")) return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  if (h.includes(":")) return true;
  return !h.includes(".");
}

/** The first web link of a message that may get a card, or null. Private addresses give null. */
export function firstPreviewLink(text: string): string | null {
  const re = /https?:\/\/[^\s<>"'`]+/gi;
  for (const m of text.matchAll(re)) {
    // Drop punctuation that ends a sentence or closes a bracket after the link.
    let raw = m[0].replace(/[.,;:!?)\]}]+$/, "");
    if (raw.includes("](")) raw = raw.slice(0, raw.indexOf("]("));
    let u: URL;
    try { u = new URL(raw); } catch { continue; }
    if (u.username || u.password || isPrivateHost(u.hostname)) continue;
    return u.href;
  }
  return null;
}
