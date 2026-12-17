// Pure logic of the meeting suggestion. A chat that talks about a meeting shows a Schedule a meeting offer.
// The local model extracts the values. The state is in ../state/meetingSuggest.svelte.ts.
import type { MemberView, MessageView } from "../types";

/** A hint as the model finds it. Every value except the title can be missing. */
export interface MeetingHint {
  title: string;
  /** Local date as YYYY-MM-DD. */
  date: string | null;
  /** Local time as HH:MM. */
  time: string | null;
  minutes: number | null;
  people: string[];
}

/** One chat line for the model. */
export interface ChatLine { author: string; text: string }

/** How many of the newest messages decide if the offer shows. */
export const WATCH_MESSAGES = 4;
/** Messages older than this do not trigger the offer. */
export const WATCH_MS = 6 * 3_600_000;
/** How many of the newest messages go to the model. */
export const MODEL_MESSAGES = 8;

// Words that talk about a meeting, in English and German.
const MEETING_WORDS = /\b(meet|meeting|meetings|call|sync|catch[- ]?up|stand[- ]?up|huddle|schedule|appointment|zoom|teams|webex|treffen|termin|besprechung|telko|telefonat|abstimmung|verabreden)\b/i;
// A day or a time of day.
const WHEN_WORDS = /\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|this week|heute|morgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|nächste woche|naechste woche|diese woche)\b|\b\d{1,2}(:\d{2})?\s?(am|pm|uhr|h)\b|\b(at|um|@)\s?\d{1,2}(:\d{2})?\b/i;

/** True when a text mentions a meeting together with a day or a time. */
export function looksLikeMeeting(text: string): boolean {
  return MEETING_WORDS.test(text) && WHEN_WORDS.test(text);
}

/** The newest message that triggers the offer, or null. Only recent messages count. */
export function triggerMessage(messages: MessageView[], now: number): MessageView | null {
  const recent = messages.filter((m) => !m.parentId && m.text.trim() !== "").slice(-WATCH_MESSAGES);
  for (let i = recent.length - 1; i >= 0; i--) {
    const m = recent[i];
    const age = now - Date.parse(m.created);
    if (age > WATCH_MS) return null;
    if (looksLikeMeeting(m.text)) return m;
  }
  return null;
}

/** The chat lines for the model. The newest stay. */
export function chatLines(messages: MessageView[], plain: (markdown: string) => string): ChatLine[] {
  return messages
    .filter((m) => !m.parentId)
    .map((m) => ({ author: m.authorName, text: plain(m.text).trim() }))
    .filter((l) => l.text !== "")
    .slice(-MODEL_MESSAGES);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local time as "YYYY-MM-DD HH:MM" for the prompt. */
export function localNow(d: Date): string {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

/** Reads the JSON of the command. Returns null for "null" and for bad data. */
export function parseHint(json: string): MeetingHint | null {
  let v: unknown;
  try { v = JSON.parse(json); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const title = typeof o.title === "string" ? o.title.trim() : "";
  if (!title) return null;
  const date = typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null;
  const time = typeof o.time === "string" && /^\d{2}:\d{2}$/.test(o.time) ? o.time : null;
  const minutes = typeof o.minutes === "number" && Number.isFinite(o.minutes) && o.minutes >= 5 && o.minutes <= 480 ? Math.round(o.minutes) : null;
  const people = Array.isArray(o.people) ? o.people.filter((p): p is string => typeof p === "string" && p.trim() !== "").map((p) => p.trim()) : [];
  return { title, date, time, minutes, people };
}

const norm = (s: string) => s.trim().toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

/**
 * Finds the members that the model named. A name matches a full display name or a first name.
 * A first name that fits two members matches none. The user is never an invitee.
 */
export function matchPeople(names: string[], members: MemberView[], myId: string | null): { email: string; name: string }[] {
  const pool = members.filter((m) => m.personId !== myId && !!m.email);
  const out: { email: string; name: string }[] = [];
  for (const raw of names) {
    const n = norm(raw);
    if (!n) continue;
    let hits = pool.filter((m) => norm(m.displayName) === n);
    if (hits.length === 0) hits = pool.filter((m) => norm(m.displayName).split(/\s+/)[0] === n);
    if (hits.length !== 1) continue;
    const email = hits[0].email!.trim().toLowerCase();
    if (!out.some((o) => o.email === email)) out.push({ email, name: hits[0].displayName || email });
  }
  return out;
}
