// Pure helpers for "Jump to date".
import type { MessageView } from "../types";

/** Start of the local day of a "YYYY-MM-DD" string, in ms. NaN for a bad string. */
export function dayStartMs(value: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return Number.NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

/** The first message on or after the day start. Falls back to the newest message when all are older. The list is sorted oldest first. */
export function firstOnOrAfter(messages: MessageView[], startMs: number): MessageView | null {
  if (messages.length === 0 || Number.isNaN(startMs)) return null;
  return messages.find((m) => new Date(m.created).getTime() >= startMs) ?? messages[messages.length - 1];
}

/** True when a loaded message is older than the day start. Then the whole day is loaded and no older page is needed. */
export function reachesDate(messages: MessageView[], startMs: number): boolean {
  return messages.length > 0 && new Date(messages[0].created).getTime() < startMs;
}

/** Value for a date input, "YYYY-MM-DD" in local time. */
export function dateInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
