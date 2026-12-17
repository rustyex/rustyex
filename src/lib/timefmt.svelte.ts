// The clock format of the UI. applyTheme copies it from the settings.
// The formatters in util.ts read it, so templates update when it changes.

export type TimeFormat = "system" | "12h" | "24h";

/** fmt is the setting. system is the 12 hour choice of macOS, or undefined when it is not known. */
export const timePref = $state<{ fmt: TimeFormat; system: boolean | undefined }>({ fmt: "system", system: undefined });

/** The hour12 option for Intl. undefined lets the webview language decide. */
export function hour12(): boolean | undefined {
  if (timePref.fmt === "12h") return true;
  if (timePref.fmt === "24h") return false;
  return timePref.system;
}

/** The region of a macOS locale such as "en_US@rg=dezzzz" or "de_DE". The rg part wins. */
export function regionOf(locale: string): string | null {
  const rg = /rg=([a-z]{2})/i.exec(locale);
  if (rg) return rg[1].toUpperCase();
  const m = /^[a-z]{2,3}[_-]([A-Z]{2})/.exec(locale);
  return m ? m[1] : null;
}

/** 12 hour choice from the macOS clock settings. The 24 hour switch wins, then the region. */
export function systemHour12(c: { force24: boolean; force12: boolean; locale: string | null }): boolean | undefined {
  if (c.force24) return false;
  if (c.force12) return true;
  const region = c.locale ? regionOf(c.locale) : null;
  if (!region) return undefined;
  try {
    const hc = new Intl.DateTimeFormat("en-" + region, { hour: "numeric" }).resolvedOptions().hourCycle;
    return hc === "h11" || hc === "h12";
  } catch {
    return undefined;
  }
}

let detected = false;
/** Reads the macOS clock settings once. Does nothing outside Tauri. */
export async function detectSystemClock(): Promise<void> {
  if (detected || typeof window === "undefined" || !(window as any).__TAURI_INTERNALS__) return;
  detected = true;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    timePref.system = systemHour12(await invoke("system_clock"));
  } catch {
    // Keep the language default.
  }
}

// One formatter per clock format. The cache key is the hour12 option.
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function clockFormatter(kind: "time" | "clock"): Intl.DateTimeFormat {
  const h12 = hour12();
  const key = kind + ":" + String(h12);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { hour: kind === "time" ? "2-digit" : "numeric", minute: "2-digit", hour12: h12 });
    fmtCache.set(key, f);
  }
  return f;
}

/** Clock time, for example 09:05 AM or 09:05. Follows the time format setting. */
export const formatTime = (iso: string) => clockFormatter("time").format(new Date(iso));

/** Short clock time for the narrow message gutter, for example 2:05 or 14:05. It drops AM and PM to fit. */
export function formatClock(iso: string): string {
  const parts = clockFormatter("clock").formatToParts(new Date(iso));
  const i = parts.findIndex((p) => p.type === "dayPeriod");
  if (i < 0) return parts.map((p) => p.value).join("");
  return parts.filter((_, j) => j !== i && !(parts[j].type === "literal" && (j === i - 1 || j === i + 1))).map((p) => p.value).join("").trim();
}
