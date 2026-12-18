// The rustyex:// link scheme. Raycast, Alfred and Shortcuts open these links.
// The parser is pure. It never sends anything. A compose link only fills the draft of a space.
//
//   rustyex://space/<spaceId>                open a space
//   rustyex://person?email=<address>         open the chat with a person
//   rustyex://person?id=<personId>
//   rustyex://compose?space=<spaceId>&text=  fill the draft of a space, the user sends it
//   rustyex://join?link=<https url>&title=   join a meeting
//   rustyex://search?q=<text>                search all spaces

export type DeepRoute =
  | { kind: "space"; roomId: string }
  | { kind: "person"; email: string | null; personId: string | null }
  | { kind: "compose"; roomId: string; text: string }
  | { kind: "join"; link: string; title: string }
  | { kind: "search"; query: string };

export const LINK_SCHEME = "rustyex:";
const MAX_URL = 8192;
const MAX_TEXT = 4000;
const MAX_QUERY = 200;
const MAX_ID = 512;

const clean = (s: string | null, max: number): string => (s ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").slice(0, max);

function decode(part: string): string | null {
  try { return decodeURIComponent(part); } catch { return null; }
}

/** An address that has one @ and no spaces. The check is loose on purpose. */
export function looksLikeEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** A meeting link must use https and must not carry a login. */
export function safeMeetingLink(s: string): string | null {
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.username || u.password || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch { return null; }
}

/** Reads a link. Returns null when the link is not a valid rustyex link. */
export function parseDeepLink(raw: string): DeepRoute | null {
  const text = raw.trim();
  if (!text || text.length > MAX_URL) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol.toLowerCase() !== LINK_SCHEME) return null;
  const route = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean).map(decode);
  if (segments.includes(null)) return null;
  const arg = (segments[0] as string | undefined) ?? "";
  const q = url.searchParams;
  switch (route) {
    case "space": {
      const roomId = clean(arg || q.get("id"), MAX_ID).trim();
      return roomId ? { kind: "space", roomId } : null;
    }
    case "person": {
      const email = clean(q.get("email") || (looksLikeEmail(arg) ? arg : ""), MAX_ID).trim();
      const personId = clean(q.get("id") || (looksLikeEmail(arg) ? "" : arg), MAX_ID).trim();
      if (email && !looksLikeEmail(email)) return null;
      return email || personId ? { kind: "person", email: email || null, personId: personId || null } : null;
    }
    case "compose": {
      const roomId = clean(q.get("space") || arg, MAX_ID).trim();
      if (!roomId) return null;
      return { kind: "compose", roomId, text: clean(q.get("text"), MAX_TEXT) };
    }
    case "join": {
      const link = safeMeetingLink(q.get("link") ?? "");
      return link ? { kind: "join", link, title: clean(q.get("title"), 200).trim() || "Meeting" } : null;
    }
    case "search": {
      const query = clean(q.get("q"), MAX_QUERY).trim();
      return query ? { kind: "search", query } : null;
    }
    default:
      return null;
  }
}

/** Puts link text into a draft. An empty draft takes the text. A draft with text gets the new text on a new line. */
export function mergeDraft(existing: string, text: string): string {
  if (!text) return existing;
  if (!existing.trim()) return text;
  return existing.replace(/\s+$/, "") + "\n" + text;
}

/** Builds a link. The tests and the docs use it. */
export function buildLink(route: DeepRoute): string {
  const e = encodeURIComponent;
  switch (route.kind) {
    case "space": return "rustyex://space/" + e(route.roomId);
    case "person": return "rustyex://person?" + (route.email ? "email=" + e(route.email) : "id=" + e(route.personId ?? ""));
    case "compose": return "rustyex://compose?space=" + e(route.roomId) + (route.text ? "&text=" + e(route.text) : "");
    case "join": return "rustyex://join?link=" + e(route.link) + "&title=" + e(route.title);
    case "search": return "rustyex://search?q=" + e(route.query);
  }
}
