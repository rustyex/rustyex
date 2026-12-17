// Picks the lines that the caption overlay shows.
import type { TranscriptLine } from "../types";

export interface Caption {
  /** Index of the line in the session. A stable key for the overlay. */
  key: number;
  speaker: string;
  text: string;
}

/** Keeps the end of a long text, at a word start, with "..." in front. */
export function tailText(text: string, maxChars: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= maxChars) return t;
  const cut = t.slice(t.length - maxChars);
  const space = cut.indexOf(" ");
  return "..." + (space >= 0 && space < cut.length - 1 ? cut.slice(space + 1) : cut);
}

/** The last `count` lines that have text. */
export function lastCaptions(lines: TranscriptLine[], count = 2, maxChars = 140): Caption[] {
  const out: Caption[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < count; i--) {
    const text = tailText(lines[i].text, maxChars);
    if (text) out.unshift({ key: i, speaker: lines[i].speaker, text });
  }
  return out;
}
