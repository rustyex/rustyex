// Health of the Webex SDK features. The bridge and its callers report each success and failure here.
// Settings, Advanced reads it. The store keeps times, a fail count and a short reason.
// It never keeps tokens, ids, names or message text. A reason holds a fixed stage text, the error name and the HTTP status.

export const SDK_FEATURES = [
  { id: "avatars", label: "Space avatars" },
  { id: "reactions", label: "Reactions" },
  { id: "readMarkers", label: "Read markers" },
  { id: "saved", label: "Saved messages" },
  { id: "notifyLevels", label: "Notification levels" },
  { id: "favorites", label: "Favorites" },
  { id: "serverSearch", label: "Server search" },
  { id: "live", label: "Live events" },
] as const;

export type SdkFeature = (typeof SDK_FEATURES)[number]["id"];

export interface FeatureRecord {
  /** Time of the last success in ms, or null. */
  okAt: number | null;
  /** Time of the last failure in ms, or null. */
  failAt: number | null;
  /** Short reason of the last failure. */
  reason: string | null;
  /** Failures since the start. */
  fails: number;
  /** The outcome of the last report. It decides the state, so two reports in the same ms stay in order. */
  last?: "ok" | "fail" | null;
}

export type StatusSnapshot = Record<SdkFeature, FeatureRecord>;

const MAX_REASON = 80;
/** A class name of an error. It ends in Error or Exception. */
const ERROR_NAME = /^(?:[A-Z][A-Za-z0-9]{0,30})?(?:Error|Exception)$/;
/** The HTTP error classes of the Webex SDK. Their names do not end in Error. */
const HTTP_ERROR_NAMES = new Set([
  "BadRequest", "Unauthorized", "PaymentRequired", "Forbidden", "NotFound", "MethodNotAllowed", "NotAcceptable", "RequestTimeout",
  "Conflict", "Gone", "PreconditionFailed", "TooManyRequests", "InternalServerError", "NotImplemented", "BadGateway",
  "ServiceUnavailable", "GatewayTimeout", "NetworkOrCORSError",
]);
const empty = (): FeatureRecord => ({ okAt: null, failAt: null, reason: null, fails: 0, last: null });
const fresh = (): StatusSnapshot => Object.fromEntries(SDK_FEATURES.map((f) => [f.id, empty()])) as StatusSnapshot;

let records: StatusSnapshot = fresh();
const listeners = new Set<(s: StatusSnapshot) => void>();

function emit() {
  for (const fn of listeners) fn(records);
}

/** Cleans a reason. It cuts the text at "bearer" and masks addresses, links and long token-like strings. */
export function sanitizeReason(text: string): string {
  let s = String(text).split(/bearer/i)[0];
  s = s.replace(/(?:https?|wss?):\/\/\S+/gi, "<url>");
  s = s.replace(/[^\s@]+@[^\s@]+/g, "<email>");
  s = s.replace(/[A-Za-z0-9_\-.=+/]{24,}/g, "<id>");
  s = s.replace(/\s+/g, " ").trim();
  return s.length > MAX_REASON ? s.slice(0, MAX_REASON - 3).trimEnd() + "..." : s;
}

/** Builds the reason from a stage text and an optional error. It keeps the error name and the HTTP status only. */
export function reasonOf(stage: string, e?: unknown): string {
  const parts = [stage];
  if (e !== undefined && e !== null) {
    const err = e as { name?: unknown; statusCode?: unknown; status?: unknown };
    // An error name is a class name such as TypeError or WebexHttpError. Anything else is dropped, because it could carry a name or text.
    const raw = typeof err.name === "string" ? err.name : typeof e === "string" ? "" : "Error";
    const name = ERROR_NAME.test(raw) || HTTP_ERROR_NAMES.has(raw) ? raw : "";
    const status = Number(err.statusCode ?? err.status);
    if (name) parts.push(name);
    if (Number.isInteger(status) && status >= 100 && status <= 599) parts.push("HTTP " + status);
  }
  return sanitizeReason(parts.join(" "));
}

/** Notes a success of a feature. */
export function reportOk(feature: SdkFeature, now = Date.now()): void {
  const r = records[feature];
  records = { ...records, [feature]: { ...r, okAt: now, last: "ok" } };
  emit();
}

/** Notes a failure of a feature. The stage is a short fixed text, for example "Could not send the reaction". */
export function reportFail(feature: SdkFeature, stage: string, e?: unknown, now = Date.now()): void {
  const r = records[feature];
  records = { ...records, [feature]: { ...r, failAt: now, reason: reasonOf(stage, e), fails: r.fails + 1, last: "fail" } };
  emit();
}

/** The current records. */
export function statusSnapshot(): StatusSnapshot {
  return records;
}

/** Svelte store contract. The callback runs at once and after each change. */
export function subscribe(fn: (s: StatusSnapshot) => void): () => void {
  listeners.add(fn);
  fn(records);
  return () => { listeners.delete(fn); };
}

/** Clears all records. Logout and tests use it. */
export function resetStatus(): void {
  records = fresh();
  emit();
}

/** Sets records for the demo. Features that the list lacks stay as they are. */
export function seedStatus(list: Partial<Record<SdkFeature, Partial<FeatureRecord>>>): void {
  const next = { ...records };
  for (const f of SDK_FEATURES) {
    const p = list[f.id];
    if (p) next[f.id] = { ...empty(), ...p, reason: p.reason ? sanitizeReason(p.reason) : null };
  }
  records = next;
  emit();
}

/** True when no feature has a record yet. */
export function statusEmpty(s: StatusSnapshot = records): boolean {
  return SDK_FEATURES.every((f) => s[f.id].okAt === null && s[f.id].failAt === null);
}

export type FeatureState = "active" | "idle" | "unavailable" | "off" | "failed";

export interface StatusEnv {
  /** True when the SDK can load. Demo mode counts as true. */
  sdk: boolean;
  /** The setting "Extended Webex features". */
  bridge: boolean;
}

/** The state that the panel shows. A failure counts when it is newer than the last success. Idle means no call yet. */
export function featureState(r: FeatureRecord, env: StatusEnv): FeatureState {
  if (!env.sdk) return "unavailable";
  if (!env.bridge) return "off";
  const failed = r.last ? r.last === "fail" : r.failAt !== null && (r.okAt === null || r.failAt > r.okAt);
  if (failed) return "failed";
  return r.okAt === null ? "idle" : "active";
}

export const STATE_LABEL: Record<FeatureState, string> = {
  active: "Active",
  idle: "Not used yet",
  unavailable: "Not available without the SDK",
  off: "Off in settings",
  failed: "Failed",
};

export interface ReportEnv extends StatusEnv {
  version: string;
  os: string;
  demo: boolean;
  now: number;
}

const iso = (ms: number | null) => (ms === null ? "never" : new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"));

/** A plain text report for a bug report. It has no ids, names, tokens or message text. */
export function diagnosticsReport(s: StatusSnapshot, env: ReportEnv): string {
  const lines = [
    "rustyex Webex SDK diagnostics",
    "Time: " + iso(env.now),
    "Version: " + sanitizeReason(env.version),
    "System: " + sanitizeReason(env.os),
    "Mode: " + (env.demo ? "demo" : "app"),
    "Webex SDK: " + (env.sdk ? "present" : "missing"),
    "Extended Webex features: " + (env.bridge ? "on" : "off"),
    "",
  ];
  for (const f of SDK_FEATURES) {
    const r = s[f.id];
    const state = featureState(r, env);
    let line = f.label + ": " + STATE_LABEL[state] + ". Last success " + iso(r.okAt) + ". Failures " + r.fails + ".";
    if (r.failAt !== null) line += " Last failure " + iso(r.failAt) + ", " + (r.reason ?? "no reason") + ".";
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}
