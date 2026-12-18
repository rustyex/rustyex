// Pure logic of the local assist features. Time ranges, rewrite presets and translations.
// The state is in ../state/assist.svelte.ts.
import type { MessageView, UnreadSpaceInput } from "../types";

/** A time range of a space summary. */
export interface SummaryRange {
  id: "hour" | "day" | "week";
  /** The menu label. */
  label: string;
  /** The phrase that goes into the prompt. */
  phrase: string;
  ms: number;
}

export const SUMMARY_RANGES: SummaryRange[] = [
  { id: "hour", label: "Last hour", phrase: "the last hour", ms: 3_600_000 },
  { id: "day", label: "Last day", phrase: "the last day", ms: 86_400_000 },
  { id: "week", label: "Last week", phrase: "the last week", ms: 7 * 86_400_000 },
];

/** At most this many messages go into one range summary. The newest stay. */
export const RANGE_MAX_MESSAGES = 150;
/** At most this many characters of one message go into the prompt. */
const MESSAGE_CHARS = 1000;

type Plain = (markdown: string, max: number) => string;

function toInput(m: MessageView, timeLabel: (iso: string) => string, plain: Plain) {
  return { author: m.authorName, time: timeLabel(m.created), text: plain(m.text, MESSAGE_CHARS), mentionsMe: m.mentionsMe };
}

/** The messages of a space inside a time range as one summary input. Null when the range holds no text. */
export function rangeSpace(
  title: string,
  messages: MessageView[],
  range: SummaryRange,
  now: number,
  timeLabel: (iso: string) => string,
  plain: Plain,
): UnreadSpaceInput | null {
  const from = now - range.ms;
  const kept = messages
    .filter((m) => Date.parse(m.created) >= from && Date.parse(m.created) <= now + 60_000)
    .sort((a, b) => a.created.localeCompare(b.created))
    .map((m) => toInput(m, timeLabel, plain))
    .filter((m) => m.text.trim() !== "")
    .slice(-RANGE_MAX_MESSAGES);
  return kept.length > 0 ? { title, messages: kept } : null;
}

/** The parent and the replies of a thread as one summary input. Null when the thread holds no text. */
export function threadSpace(
  title: string,
  parent: MessageView,
  replies: MessageView[],
  timeLabel: (iso: string) => string,
  plain: Plain,
): UnreadSpaceInput | null {
  const all = [parent, ...[...replies].sort((a, b) => a.created.localeCompare(b.created))]
    .map((m) => toInput(m, timeLabel, plain))
    .filter((m) => m.text.trim() !== "")
    .slice(-RANGE_MAX_MESSAGES);
  return all.length > 0 ? { title, messages: all } : null;
}

/** A rewrite preset. The id goes to the Rust command. */
export interface RewritePreset {
  id: "spelling" | "shorter" | "formal" | "friendly";
  label: string;
}

export const REWRITE_PRESETS: RewritePreset[] = [
  { id: "spelling", label: "Fix spelling" },
  { id: "shorter", label: "Shorter" },
  { id: "formal", label: "More formal" },
  { id: "friendly", label: "More friendly" },
];

/** The cache key of a translation. */
export function translationKey(messageId: string, language: string): string {
  return messageId + "|" + language.toLowerCase();
}

/** The English name of a language code such as "de-DE". Falls back to English. */
export function languageName(code: string): string {
  const base = code.split(/[-_]/)[0];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(base) ?? "English";
  } catch {
    return "English";
  }
}

/** Codes of the picker languages. The UI shows each name in the app language. */
const LANGUAGE_CODES: Record<string, string> = {
  English: "en", German: "de", French: "fr", Spanish: "es", Italian: "it", Portuguese: "pt", Dutch: "nl", Polish: "pl",
  Turkish: "tr", Russian: "ru", Ukrainian: "uk", Arabic: "ar", Hindi: "hi", Chinese: "zh", Japanese: "ja", Korean: "ko",
};

/** The name of a picker language in the UI language, for example "Deutsch" for German in a German UI. The model still gets the English name. */
export function languageLabel(name: string, uiTag: string): string {
  const code = LANGUAGE_CODES[name];
  if (!code) return name;
  try {
    const label = new Intl.DisplayNames([uiTag], { type: "language" }).of(code);
    return label ? label.charAt(0).toLocaleUpperCase(uiTag) + label.slice(1) : name;
  } catch {
    return name;
  }
}

/** Languages in the picker. The first entry follows the UI. */
export const TRANSLATE_LANGUAGES = [
  "English", "German", "French", "Spanish", "Italian", "Portuguese", "Dutch", "Polish", "Turkish", "Russian",
  "Ukrainian", "Arabic", "Hindi", "Chinese", "Japanese", "Korean",
];

/** The language of a translation. A saved choice wins. "auto" and empty follow the UI language. */
export function targetLanguage(saved: string | null | undefined, uiLocale: string): string {
  if (saved && saved !== "auto") return saved;
  return languageName(uiLocale || "en");
}
