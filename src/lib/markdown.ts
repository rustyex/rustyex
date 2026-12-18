import { marked } from "marked";
import DOMPurify from "dompurify";
import { splitLinks } from "./linkify";

// The id of the signed in person. Set before each render.
let currentMe: string | null = null;

function decodeId(id: string): string {
  try { return atob(id.replace(/-/g, "+").replace(/_/g, "/")); } catch { return id; }
}

function isMe(id: string): boolean {
  if (!currentMe || !id) return false;
  if (id === currentMe) return true;
  // TODO: Webex html uses the raw uuid in data-object-id. The REST id is base64 of ciscospark://us/PEOPLE/uuid.
  return decodeId(currentMe).endsWith("/" + id);
}

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer nofollow");
  }
  if (node.hasAttribute("data-mention")) {
    node.classList.add("mention");
    const id = node.getAttribute("data-mention") ?? "";
    if (id !== "all" && node.getAttribute("data-type") === "person") {
      node.setAttribute("role", "button");
      node.setAttribute("tabindex", "0");
    }
    if (id === "all" || node.getAttribute("data-type") === "groupMention" || isMe(id)) node.classList.add("me");
  }
});

const ALLOWED_TAGS = [
  "a", "p", "br", "strong", "b", "em", "i", "del", "code", "pre", "blockquote", "ul", "ol", "li",
  "h1", "h2", "h3", "h4", "h5", "h6", "hr", "table", "thead", "tbody", "tr", "th", "td", "span",
];
const ALLOWED_ATTR = ["href", "title", "data-mention", "data-type", "role", "tabindex"];
const URI = /^(?:https?|mailto):/i;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Webex mention markdown. See https://developer.webex.com/docs/api/basics
// TODO: Check the exact personId form against the live API. The display name after the pipe is optional.
const MENTION_TAG = /<@personId:([^|>\s]+)(?:\|([^>]*))?>/g;
const ALL_TAG = /<@all>/g;

function mentionSpan(id: string, label: string, type = "person"): string {
  return '<span data-mention="' + esc(id) + '" data-type="' + type + '">@' + esc(label) + "</span>";
}

/** Turns web addresses in text nodes into links. Text inside links, code and mentions stays as it is. */
function linkify(root: DocumentFragment) {
  const doc = document;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text;
    if (!/https?:\/\/|www\./i.test(t.data)) continue;
    if (t.parentElement?.closest("a, code, pre, [data-mention]")) continue;
    nodes.push(t);
  }
  for (const t of nodes) {
    const parts = splitLinks(t.data);
    if (!parts.some((p) => p.href)) continue;
    const frag = doc.createDocumentFragment();
    for (const p of parts) {
      if (!p.href) { frag.append(p.text); continue; }
      const a = doc.createElement("a");
      a.setAttribute("href", p.href);
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer nofollow");
      a.textContent = p.text;
      frag.append(a);
    }
    t.replaceWith(frag);
  }
}

/** Sanitizes html and makes plain web addresses clickable. */
function clean(html: string): string {
  if (typeof document === "undefined") return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOWED_URI_REGEXP: URI });
  const frag = DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR, ALLOWED_URI_REGEXP: URI, RETURN_DOM_FRAGMENT: true });
  if (!frag) return "";
  linkify(frag);
  const box = document.createElement("div");
  box.append(frag);
  return box.innerHTML;
}

const cache = new Map<string, string>();
function remember(key: string, build: () => string): string {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const out = build();
  if (cache.size > 3000) cache.clear();
  cache.set(key, out);
  return out;
}

/** Render markdown to sanitized HTML. Raw HTML in the input is removed. Mention tags become highlighted spans. */
export function renderMarkdown(src: string, meId: string | null = null): string {
  return remember("m|" + meId + "|" + src, () => {
    currentMe = meId;
    const prepared = src
      .replace(MENTION_TAG, (_, id: string, name?: string) => mentionSpan(id, name || "person"))
      .replace(ALL_TAG, () => mentionSpan("all", "all", "groupMention"));
    const raw = marked.parse(prepared, { gfm: true, breaks: true, async: false }) as string;
    return clean(raw);
  });
}

/** Render the html field of a Webex message. Mention elements become highlighted spans. */
export function renderHtml(html: string, meId: string | null = null): string {
  return remember("h|" + meId + "|" + html, () => {
    currentMe = meId;
    const prepared = html.replace(/<spark-mention\b([^>]*)>([\s\S]*?)<\/spark-mention>/gi, (_, attrs: string, inner: string) => {
      const id = /data-object-id="([^"]*)"/.exec(attrs)?.[1] ?? "";
      const type = /data-object-type="([^"]*)"/.exec(attrs)?.[1] ?? "person";
      return '<span data-mention="' + esc(id) + '" data-type="' + esc(type) + '">' + (inner.trimStart().startsWith("@") ? "" : "@") + inner + "</span>";
    });
    return clean(prepared);
  });
}

/** Pick html when the message has it, otherwise render the text as markdown. */
export function renderMessage(m: { text: string; html: string | null }, meId: string | null): string {
  return m.html ? renderHtml(m.html, meId) : renderMarkdown(m.text, meId);
}

/** One line of plain text from message markdown, for previews. Removes formatting marks and keeps link text. */
export function stripMarkdown(src: string | null | undefined, max = 0): string {
  let t = (src ?? "")
    .replace(MENTION_TAG, (_, _id: string, name?: string) => "@" + (name || "person"))
    .replace(ALL_TAG, "@all")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])([*_])([^*_\s](?:[^*_]*[^*_\s])?)\2(?![\w*])/g, "$1$3")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>+|[-*+]|\d+\.)\s+/gm, "")
    .replace(/^\s*([-*_]){3,}\s*$/gm, "")
    .replace(/\\([\\`*_{}[\]()#+.!-])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (max > 0 && t.length > max) t = t.slice(0, max - 1) + "…";
  return t;
}

/** Replace "@Name" in a draft with the Webex mention markdown. */
export function applyMentions(text: string, mentions: { id: string; name: string }[]): string {
  if (!mentions.length) return text;
  const byName = new Map(mentions.map((m) => [m.name, m.id]));
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp("(^|[^\\w])@(" + names.join("|") + ")(?![\\w])", "g");
  return text.replace(re, (_all, pre: string, name: string) => {
    const id = byName.get(name)!;
    return pre + (id === "all" ? "<@all>" : "<@personId:" + id + "|" + name + ">");
  });
}
