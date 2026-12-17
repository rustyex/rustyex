// Helpers for phone numbers.

const DIAL_CHARS = /[^0-9+*#]/g;

/** Removes spaces, dashes and brackets. A leading plus stays. */
export function normalizeNumber(raw: string): string {
  const s = raw.trim().replace(DIAL_CHARS, "");
  return s.startsWith("+") ? "+" + s.slice(1).replace(/\+/g, "") : s.replace(/\+/g, "");
}

/** True when the text has enough digits to dial. */
export function isDialable(raw: string): boolean {
  return normalizeNumber(raw).replace(/[^0-9]/g, "").length >= 3;
}

/** A tel link for a profile phone number. */
export const telLink = (raw: string) => "tel:" + normalizeNumber(raw);

/** Formats seconds as m:ss or h:mm:ss. */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + r : m + ":" + r;
}
