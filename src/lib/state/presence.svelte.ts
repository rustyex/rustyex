import { api, isTauri } from "../api";
import { getSdk } from "../bridge/sdk";
import { t } from "../i18n.svelte";
import { availabilityOf, createLivePresence, createMockPresenceSdk, lastSetError, LONG_TTL_S, setMyStatus, type Availability, type LivePresence } from "../bridge/presence";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { visibleRooms } from "./sections.svelte";

// ---------- presence ----------

let presenceTimer: ReturnType<typeof setInterval> | undefined;
let live: LivePresence | null = null;
let mock: ReturnType<typeof createMockPresenceSdk> | null = null;
let mockTimer: ReturnType<typeof setInterval> | undefined;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

/** Presence of a person, or null when unknown. */
export function statusOf(id: string | null | undefined): string | null {
  return (id && app.presence[id]) || null;
}

export function setPresence(list: { id: string; status: string | null }[], source = "live") {
  for (const p of list) {
    if (p.id === app.me?.id && app.presence[p.id] !== p.status) plog("own " + source + " " + String(p.status));
    if (app.presence[p.id] !== p.status) app.presence[p.id] = p.status;
    if (p.id === app.me?.id && !pending) adoptOwn(p.status);
  }
}

// ---------- my availability ----------

/** My availability. `until` is a time in ms, or null when it has no end. */
export const mine = $state<{ mode: Availability; until: number | null }>({ mode: "active", until: null });
let pending = false;

/** True while I am on Do not disturb. Notification code asks this before it shows a notification. */
export function dndActive(): boolean {
  return mine.mode === "dnd";
}

function adoptOwn(status: string | null) {
  // A change from another Webex client. Its end time is unknown here.
  const mode = availabilityOf(status);
  if (mode === mine.mode) return;
  // Webex sets "inactive" on its own when no client reports use. That is idle time, so Available stays my choice.
  // The heartbeat then makes me active again as soon as I use the app.
  if (mode === "away" && mine.mode === "active") return;
  mine.mode = mode;
  mine.until = null;
  clearTimeout(expiryTimer);
}

function endOfToday(): number {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d.getTime();
}

export type Duration = { minutes: number } | "today" | "forever";

function ttlSeconds(d: Duration): number {
  if (d === "forever") return LONG_TTL_S;
  const ms = d === "today" ? Math.max(60_000, endOfToday() - Date.now()) : d.minutes * 60_000;
  return Math.max(60, Math.round(ms / 1000));
}

/** Sets my availability. Available has no duration. Without the bridge the choice stays in rustyex. */
export async function setAvailability(mode: Availability, duration: Duration = "forever") {
  const me = app.me;
  if (!me) return;
  const before = { mode: mine.mode, until: mine.until };
  const ttl = mode === "active" ? undefined : ttlSeconds(duration);
  pending = true;
  applyOwn(mode, ttl ? Date.now() + ttl * 1000 : null);
  try {
    if (app.settings.bridge !== false) {
      const sdk = isTauri ? await getSdk(await api.accessToken()) : demoSdk();
      if (!(await setMyStatus(sdk, mode, ttl, me.id))) { plog("set " + mode + " failed " + (lastSetError ?? "")); throw new Error(t("notice.presence.refused")); }
    }
  } catch (e) {
    applyOwn(before.mode, before.until);
    notify(t("notice.presence.fail", { error: errText(e) }));
  } finally {
    pending = false;
  }
}

function applyOwn(mode: Availability, until: number | null) {
  mine.mode = mode;
  mine.until = until;
  const me = app.me;
  if (me) app.presence[me.id] = mode === "dnd" ? "DoNotDisturb" : mode === "away" ? "inactive" : "active";
  clearTimeout(expiryTimer);
  // Webex ends the status on its own. rustyex follows at the same time.
  if (until) expiryTimer = setTimeout(() => applyOwn("active", null), Math.min(Math.max(0, until - Date.now()), 2_000_000_000));
}

// ---------- live updates ----------

function demoSdk() {
  mock ??= createMockPresenceSdk();
  return mock;
}

/** One batched call for the people of the direct rooms that the room list shows. */
export async function refreshPresence() {
  const others = visibleRooms().filter((r) => r.isDirect && r.personId).map((r) => r.personId!);
  const ids = [...new Set(app.me ? [app.me.id, ...others] : others)];
  if (ids.length === 0) return;
  try { setPresence(await api.peopleStatus(ids), "people"); } catch { /* presence is optional */ }
  if (live && app.me) await live.track([app.me.id, ...ids]);
}

const DEMO_STATES = ["active", "inactive", "dnd", "meeting", "call", "ooo"];

function startLive() {
  if (app.settings.bridge === false) return;
  live = createLivePresence({
    getSdk: async () => (isTauri ? getSdk(await api.accessToken()) : demoSdk()),
    onUpdate: (list) => setPresence(list),
  });
  if (!isTauri) {
    // Demo mode. A change of one contact every few seconds shows live updates.
    mockTimer = setInterval(() => {
      const ids = Object.keys(app.presence).filter((id) => id !== app.me?.id && app.presence[id]);
      if (!mock || ids.length === 0) return;
      mock.emit(ids[Math.floor(Math.random() * ids.length)], DEMO_STATES[Math.floor(Math.random() * DEMO_STATES.length)]);
    }, 8_000);
  }
}

// ---------- keep my status active ----------
// Webex marks a person active while one of their clients reports use. rustyex reports use the same way.
// The report runs only while I chose Available and used the app in the last few minutes.

const ACTIVE_TTL_S = 10 * 60;
const HEARTBEAT_MS = 4 * 60_000;
const IDLE_MS = 10 * 60_000;
/** Statuses that another source sets. The heartbeat leaves them alone. */
const BUSY = new Set(["meeting", "call", "presenting", "DoNotDisturb", "OutOfOffice"]);
let lastUse = Date.now();
let lastReturn = 0;
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
/** The shortest time between two reports when I come back to the app. */
const RETURN_GAP_MS = 15_000;

/** Reports use at once when I come back, so my status turns active without a wait for the next timer. */
function onReturn() {
  if (document.hidden || Date.now() - lastReturn < RETURN_GAP_MS) return;
  lastReturn = Date.now();
  void heartbeat();
  if (app.phase === "ready") void refreshPresence();
}

const markUse = () => {
  const idle = Date.now() - lastUse > HEARTBEAT_MS;
  lastUse = Date.now();
  if (idle) onReturn();
};
const onVisible = () => { if (!document.hidden) { lastUse = Date.now(); onReturn(); } };
const USE_EVENTS = ["pointerdown", "keydown", "wheel", "focus"] as const;

/** Writes a short line to the UI log. It holds states only, never ids or names. */
function plog(msg: string) {
  if (!isTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg: "[presence] " + msg })).catch(() => {});
}

async function heartbeat() {
  const me = app.me;
  if (!me || !isTauri || app.settings.bridge === false || pending) return plog("skip setup");
  if (mine.mode !== "active" || document.hidden || Date.now() - lastUse > IDLE_MS) {
    return plog("skip mode=" + mine.mode + " hidden=" + document.hidden + " idleS=" + Math.round((Date.now() - lastUse) / 1000));
  }
  if (BUSY.has(app.presence[me.id] ?? "")) return plog("skip busy=" + app.presence[me.id]);
  try {
    const sdk = await getSdk(await api.accessToken());
    const ok = await setMyStatus(sdk, "active", ACTIVE_TTL_S, me.id);
    if (!ok) plog("heartbeat failed " + (lastSetError ?? ""));
    if (ok) app.presence[me.id] = "active";
  } catch (e) { plog("heartbeat sdk " + String((e as Error)?.name ?? "Error").slice(0, 40)); }
}

function startHeartbeat() {
  for (const e of USE_EVENTS) window.addEventListener(e, markUse, { passive: true });
  document.addEventListener("visibilitychange", onVisible);
  heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_MS);
  void heartbeat();
}

function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  heartbeatTimer = undefined;
  for (const e of USE_EVENTS) window.removeEventListener(e, markUse);
  document.removeEventListener("visibilitychange", onVisible);
}

export function startPresence() {
  stopPresence();
  startLive();
  startHeartbeat();
  void refreshPresence();
  presenceTimer = setInterval(() => { if (app.phase === "ready" && !document.hidden) void refreshPresence(); }, 60_000);
}

export function stopPresence() {
  stopHeartbeat();
  clearInterval(presenceTimer);
  presenceTimer = undefined;
  clearInterval(mockTimer);
  mockTimer = undefined;
  clearTimeout(expiryTimer);
  live?.stop();
  live = null;
  mock = null;
  mine.mode = "active";
  mine.until = null;
}
