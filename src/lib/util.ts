import { isTauri } from "./api";
import { stripMarkdown } from "./markdown";

// Avatar base colors. Avatar.svelte mixes each into a muted tint with a matching text shade (contrast 5.7 or more).
const COLORS = ["#c4343b", "#b24e0c", "#8a6000", "#1f7a50", "#0f766e", "#3556c8", "#7a3fb0", "#b3307f"];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function colorFor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
}

import { formatClock, formatTime, hour12 } from "./timefmt.svelte";
import { dateFormat, formatNumber, t as tr } from "./i18n.svelte";

// The formatters follow the app language. Build them when a value is formatted, so a language change applies.
const dayFmt = () => dateFormat({ weekday: "long", month: "short", day: "numeric", year: "numeric" });
const shortFmt = () => dateFormat({ month: "short", day: "numeric" });
const weekdayFmt = () => dateFormat({ weekday: "long", month: "long", day: "numeric" });
export { formatClock, formatTime };

/** Relative time, for example "just now", "5m ago", "3h ago", "2d ago". Older dates show the day. */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const secs = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (secs < 45) return tr("util.justNow");
  const mins = Math.round(secs / 60);
  if (mins < 60) return tr("util.ago.minutes", { n: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return tr("util.ago.hours", { n: hours });
  const days = Math.floor(hours / 24);
  return days < 7 ? tr("util.ago.days", { n: days }) : shortFmt().format(new Date(iso));
}

/** One line of plain text from message markdown, at most 140 chars. */
export function plainText(markdown: string): string {
  return stripMarkdown(markdown, 140);
}

/** Glyph inside a presence badge. A plain dot has none. */
export type StatusGlyph = "clock" | "moon" | "video" | "phone" | "screen" | "plane";

/** Label and color of a presence value from the People API. The label is in the app language. Returns null when no dot should show. */
export function statusInfo(status: string | null | undefined): { label: string; color: string; ring: boolean; glyph?: StatusGlyph } | null {
  switch (status) {
    case "active": return { label: tr("status.active"), color: "var(--ok)", ring: false };
    case "inactive": return { label: tr("status.away"), color: "var(--fg-muted)", ring: false, glyph: "clock" };
    case "DoNotDisturb": return { label: tr("status.dnd"), color: "var(--fg-muted)", ring: false, glyph: "moon" };
    case "meeting": return { label: tr("util.presence.meeting"), color: "var(--danger)", ring: false, glyph: "video" };
    case "call": return { label: tr("util.presence.call"), color: "var(--danger)", ring: false, glyph: "phone" };
    case "presenting": return { label: tr("util.presence.presenting"), color: "var(--danger)", ring: false, glyph: "screen" };
    case "OutOfOffice": return { label: tr("status.ooo"), color: "var(--fg-muted)", ring: false, glyph: "plane" };
    default: return null;
  }
}

/** The UUID inside a Webex room id, which is base64 of "ciscospark://us/ROOM/UUID". Null when the id has another form. */
export function roomUuid(id: string): string | null {
  try {
    const raw = atob(id.replace(/-/g, "+").replace(/_/g, "/"));
    const m = /\/ROOM\/([0-9a-f-]{36})$/i.exec(raw);
    return m ? m[1] : null;
  } catch { return null; }
}

/** The Webex deep link that opens a space in the Webex app. */
export function spaceDeepLink(id: string): string {
  return "webexteams://im?space=" + (roomUuid(id) ?? id);
}

export const formatDay = (iso: string) => dayFmt().format(new Date(iso));
export const dayKey = (iso: string) => new Date(iso).toDateString();

/** Local time in a time zone with the zone name, for example "18:20 local time, Europe/Berlin". Null for an unknown zone. */
export function formatLocalTime(timezone: string, now: number = Date.now()): string | null {
  try {
    const time = dateFormat({ hour: "2-digit", minute: "2-digit", hour12: hour12(), timeZone: timezone }).format(now);
    return tr("util.localTime", { time, zone: timezone });
  } catch { return null; }
}

/** Calendar date such as "Mar 4, 2021". */
export const formatDate = (iso: string) => dateFormat({ year: "numeric", month: "short", day: "numeric" }).format(new Date(iso));

/** Short label for a room list row. Time today, otherwise the date. */
export function formatShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? formatTime(d.toISOString()) : shortFmt().format(d);
}

/** Heading for a group of meetings. Today, Tomorrow or a weekday with date. */
export function formatGroupDay(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  if (d.toDateString() === today.toDateString()) return tr("day.today");
  if (d.toDateString() === tomorrow.toDateString()) return tr("day.tomorrow");
  return weekdayFmt().format(d);
}

/** Date and time for a list entry. Today shows only the time. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const t = formatTime(d.toISOString());
  return d.toDateString() === new Date().toDateString() ? tr("day.todayAt", { time: t }) : shortFmt().format(d) + ", " + t;
}

/** A file size such as 1.5 MB. The decimal mark follows the app language. */
export function formatBytes(n: number | null | undefined): string {
  if (n == null) return "";
  const num = (v: number, digits: number) => formatNumber(v, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return num(n / 1024, n < 10 * 1024 ? 1 : 0) + " KB";
  if (n < 1024 * 1024 * 1024) return num(n / 1024 / 1024, n < 10 * 1024 * 1024 ? 1 : 0) + " MB";
  return num(n / 1024 / 1024 / 1024, 1) + " GB";
}

export function fileLabel(url: string, index: number): string {
  try {
    const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
    if (last.includes(".") && last.length < 60) return last;
  } catch { /* fall through */ }
  return tr("util.attachment", { n: index + 1 });
}

/** Open a link in the system browser. Only http, https and mailto are allowed. */
export async function openExternal(url: string) {
  if (!/^(https?:|mailto:)/i.test(url)) return;
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function errText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return tr("util.unknownError");
}
