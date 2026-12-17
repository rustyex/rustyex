// Pure formatting of a space export. The input is the local cache, oldest first.
import type { FileInfo, MessageView } from "../types";

export interface ExportFile { url: string; name: string }

function fileName(url: string, names: Record<string, string>): string {
  if (names[url]) return names[url];
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    return last || "file";
  } catch { return "file"; }
}

/** Name and link of each file in a message. Files stay links. */
export function exportFiles(m: MessageView, names: Record<string, string> = {}): ExportFile[] {
  return m.files.map((url) => ({ url, name: fileName(url, names) }));
}

/** Map from file url to name, from file infos. */
export function nameMap(infos: FileInfo[]): Record<string, string> {
  return Object.fromEntries(infos.map((i) => [i.url, i.name]));
}

const p2 = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
const clock = (d: Date) => p2(d.getHours()) + ":" + p2(d.getMinutes());

/** A Markdown export. Day headings and one block per message. A reply names its parent author. */
export function toMarkdown(title: string, messages: MessageView[], names: Record<string, string> = {}, exportedAt: Date = new Date()): string {
  const out: string[] = ["# " + title, "", "Exported " + day(exportedAt) + " " + clock(exportedAt) + ". " + messages.length + (messages.length === 1 ? " message." : " messages."), ""];
  const byId = new Map(messages.map((m) => [m.id, m]));
  let lastDay = "";
  for (const m of messages) {
    const d = new Date(m.created);
    if (day(d) !== lastDay) {
      lastDay = day(d);
      out.push("## " + lastDay, "");
    }
    const reply = m.parentId ? " (reply to " + (byId.get(m.parentId)?.authorName ?? m.parentAuthor ?? "a message") + ")" : "";
    out.push("**" + m.authorName + "** " + clock(d) + (m.edited ? " (edited)" : "") + reply, "");
    const body = m.text.trim();
    if (body) out.push(body, "");
    for (const f of exportFiles(m, names)) out.push("- [" + f.name + "](" + f.url + ")");
    if (m.files.length > 0) out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** A JSON export with one object per message. */
export function toJson(title: string, roomId: string, messages: MessageView[], names: Record<string, string> = {}, exportedAt: Date = new Date()): string {
  return JSON.stringify(
    {
      space: { id: roomId, title },
      exportedAt: exportedAt.toISOString(),
      messageCount: messages.length,
      messages: messages.map((m) => ({
        id: m.id,
        parentId: m.parentId,
        author: { id: m.authorId, name: m.authorName },
        created: m.created,
        edited: m.edited,
        text: m.text,
        files: exportFiles(m, names),
      })),
    },
    null,
    2,
  ) + "\n";
}

/** A safe file name such as "Platform team 2026-12-17.md". */
export function exportFileName(title: string, ext: "md" | "json", now: Date = new Date()): string {
  const base = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+/, "") || "space";
  return base + " " + day(now) + "." + ext;
}
