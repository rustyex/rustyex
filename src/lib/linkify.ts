// Finds web addresses in plain text, so messages can show them as links.

/** A web address in plain text. It starts with http, https or www. */
const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
/** Characters that end a sentence and are rarely the last character of a web address. */
const TRAIL = /[.,;:!?)\]}'"]+$/;

/** Splits plain text into text parts and web addresses. A closing bracket stays in the address when it has a match. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    let url = m[0];
    const trail = TRAIL.exec(url)?.[0] ?? "";
    let cut = trail.length;
    // Keep ")" when the address has an open "(", as in Wikipedia links.
    while (cut > 0 && url[url.length - cut] === ")" && (url.slice(0, url.length - cut).split("(").length > url.slice(0, url.length - cut).split(")").length)) cut--;
    url = url.slice(0, url.length - cut);
    if (!url || url.toLowerCase() === "www.") continue;
    const start = m.index ?? 0;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: url, href: /^www\./i.test(url) ? "https://" + url : url });
    last = start + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

