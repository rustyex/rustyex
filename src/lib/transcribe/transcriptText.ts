// Reads a saved transcript file back into lines. Mirrors `parse_lines` in crates/rustyex-transcribe/src/markdown.rs.
// The index of a line counts transcript lines from 0. The search command returns the same index.

export interface TranscriptEntry {
  index: number;
  /** Clock time as HH:MM:SS. */
  time: string;
  speaker: string;
  text: string;
}

export interface ParsedTranscript {
  /** The lines before the first transcript line, for example the title and the date. */
  head: string[];
  entries: TranscriptEntry[];
}

const CLOCK = /^\d\d:\d\d:\d\d$/;

/** Splits "Name**: text" at the first closing "**:" that has no backslash before it. */
function splitSpeaker(s: string): [string, string] | null {
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) escaped = false;
    else if (c === "\\") escaped = true;
    else if (s.startsWith("**:", i)) return [s.slice(0, i), s.slice(i + 3)];
  }
  return null;
}

const unescape = (s: string) => s.replace(/\\(.)/g, "$1");

export function parseTranscript(md: string): ParsedTranscript {
  const head: string[] = [];
  const entries: TranscriptEntry[] = [];
  for (const raw of md.split("\n")) {
    const entry = parseLine(raw, entries.length);
    if (entry) entries.push(entry);
    else if (entries.length === 0 && raw.trim()) head.push(raw.replace(/^#+\s*/, "").trim());
  }
  return { head, entries };
}

function parseLine(raw: string, index: number): TranscriptEntry | null {
  if (!raw.startsWith("- ")) return null;
  const rest = raw.slice(2);
  const sp = rest.indexOf(" ");
  if (sp < 0) return null;
  const time = rest.slice(0, sp);
  if (!CLOCK.test(time)) return null;
  const after = rest.slice(sp + 1);
  if (!after.startsWith("**")) return null;
  const parts = splitSpeaker(after.slice(2));
  if (!parts) return null;
  return { index, time, speaker: unescape(parts[0]), text: parts[1].trim() };
}
