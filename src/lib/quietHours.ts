// Quiet hours. The logic is pure, so unit tests can call it without a DOM.

export interface QuietConfig {
  enabled: boolean;
  /** 0 is Sunday and 6 is Saturday, as in Date.getDay. */
  days: number[];
  /** "HH:MM" in local time. */
  start: string;
  end: string;
}

export const DEFAULT_QUIET: QuietConfig = { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], start: "22:00", end: "07:00" };

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Order of the day buttons in Settings. The week starts on Monday. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Reads the quiet hours fields of the settings. Missing or broken fields fall back to the defaults. */
export function quietConfigOf(s: { quietHoursEnabled?: boolean; quietDays?: number[]; quietStart?: string; quietEnd?: string }): QuietConfig {
  return {
    enabled: s.quietHoursEnabled === true,
    days: Array.isArray(s.quietDays) ? s.quietDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_QUIET.days,
    start: parseClock(s.quietStart) === null ? DEFAULT_QUIET.start : s.quietStart!,
    end: parseClock(s.quietEnd) === null ? DEFAULT_QUIET.end : s.quietEnd!,
  };
}

/** Minutes after midnight for "HH:MM", or null when the text is not a time. */
export function parseClock(text: string | undefined | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** True when the quiet hours are on and `now` is inside the range of a chosen day.
 *  A range that ends before it starts runs overnight and belongs to the day on which it starts. */
export function isQuietAt(cfg: QuietConfig, now: Date): boolean {
  return quietEnd(cfg, now) !== null;
}

/** The end of the quiet range that contains `now`, or null when it is not quiet. */
export function quietEnd(cfg: QuietConfig, now: Date): Date | null {
  if (!cfg.enabled) return null;
  const start = parseClock(cfg.start);
  const end = parseClock(cfg.end);
  if (start === null || end === null || start === end) return null;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const today = now.getDay();
  const yesterday = (today + 6) % 7;
  const at = (dayOffset: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(Math.floor(end / 60), end % 60, 0, 0);
    return d;
  };
  if (start < end) return cfg.days.includes(today) && minutes >= start && minutes < end ? at(0) : null;
  if (minutes >= start && cfg.days.includes(today)) return at(1);
  if (minutes < end && cfg.days.includes(yesterday)) return at(0);
  return null;
}

/** Short text such as "until 07:00" for the status line. Null when it is not quiet. */
export function quietUntilText(cfg: QuietConfig, now: Date, format: (d: Date) => string): string | null {
  const end = quietEnd(cfg, now);
  return end ? "until " + format(end) : null;
}

/** Toggles a day in a list and returns a sorted copy. */
export function toggleDay(days: number[], day: number): number[] {
  return (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]).sort((a, b) => a - b);
}
