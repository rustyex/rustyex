// Pure logic of the status text and the scheduled out of office. Both stay on this Mac.
// The public People API of Webex has no field for a status text and none for an out of office time.
import { t } from "./i18n.svelte";

export const MAX_STATUS_TEXT = 100;
export const MAX_REPLY = 500;

/** A schedule. start and end are local times as YYYY-MM-DDTHH:MM, the value of a datetime-local field. */
export interface OutOfOffice {
  enabled: boolean;
  start: string;
  end: string;
  message: string;
  /** Reply in direct spaces while the schedule runs. The user turns it on. It is off by default. */
  autoReply: boolean;
}

export type Phase = "off" | "scheduled" | "active" | "ended";

const pad = (n: number) => String(n).padStart(2, "0");
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function cleanStatusText(s: string): string {
  return s.replace(/\s+/g, " ").trim().slice(0, MAX_STATUS_TEXT);
}

function localString(d: Date): string {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

/** A new schedule. It starts at the next full hour and lasts until the end of the next day. Off. */
export function defaultOutOfOffice(now: Date): OutOfOffice {
  const start = new Date(now);
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(now);
  end.setDate(end.getDate() + 1);
  end.setHours(18, 0, 0, 0);
  return { enabled: false, start: localString(start), end: localString(end), message: "", autoReply: false };
}

/** Milliseconds of a local time string, or NaN. */
export function toMs(local: string): number {
  return LOCAL.test(local) ? new Date(local).getTime() : NaN;
}

/** Reads the stored text. Bad data gives the default. */
export function parseOutOfOffice(raw: string | null, now: Date): OutOfOffice {
  const base = defaultOutOfOffice(now);
  if (!raw) return base;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return base; }
  if (!v || typeof v !== "object") return base;
  const o = v as Partial<OutOfOffice>;
  const start = typeof o.start === "string" && !Number.isNaN(toMs(o.start)) ? o.start : base.start;
  const end = typeof o.end === "string" && !Number.isNaN(toMs(o.end)) ? o.end : base.end;
  return { enabled: o.enabled === true, start, end, message: typeof o.message === "string" ? o.message.slice(0, MAX_REPLY) : "", autoReply: o.autoReply === true };
}

/** An error text when the schedule cannot run, else null. */
export function validateOutOfOffice(c: OutOfOffice): string | null {
  const s = toMs(c.start), e = toMs(c.end);
  if (Number.isNaN(s) || Number.isNaN(e)) return t("logic.ooo.err.pick");
  if (e <= s) return t("logic.ooo.err.order");
  if (c.autoReply && !c.message.trim()) return t("logic.ooo.err.message");
  return null;
}

export function phaseOf(c: OutOfOffice, now: number): Phase {
  if (!c.enabled || validateOutOfOffice({ ...c, autoReply: false }) !== null) return "off";
  if (now < toMs(c.start)) return "scheduled";
  if (now < toMs(c.end)) return "active";
  return "ended";
}

export const isActive = (c: OutOfOffice, now: number) => phaseOf(c, now) === "active";

/** Key of one run of the schedule. The list of answered people belongs to it. */
export const periodKey = (c: OutOfOffice) => c.start + "|" + c.end;

/** True when rustyex answers a message of this person now. Each person gets one reply per run. */
export function replyDue(c: OutOfOffice, now: number, answered: Record<string, true>, personId: string): boolean {
  return c.autoReply && c.message.trim() !== "" && isActive(c, now) && !answered[personId];
}

/** Text of the automatic reply. */
export function replyText(c: OutOfOffice): string {
  return c.message.trim();
}
