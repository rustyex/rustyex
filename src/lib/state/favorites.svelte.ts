// Favorites of Webex. Starred spaces show in a Favorites section at the top of the room list.
// The state syncs both ways with Webex through the SDK. Demo mode keeps it in memory.
// Without the SDK the feature is hidden. Untested against the real service.
import { api, isTauri } from "../api";
import { t } from "../i18n.svelte";
import { getSdk } from "../bridge/sdk";
import { connectMercury, listFavorites, setFavorite, setFavoritesDebug, watchFavorites } from "../bridge/favorites";
import { restIdToUuid } from "../bridge/reactions";
import { reportFail } from "../bridge/status";
import { sdkAvailable } from "../calls/availability";
import { app, notify } from "./core.svelte";

export const favorites = $state<{ ids: string[] }>({ ids: [] });

/** The conversation url by room id, from the last list. */
const urls = new Map<string, string>();
/** Webex reads the list again after this time, for changes that Mercury missed. */
const REFRESH_MS = 10 * 60_000;
let timer: ReturnType<typeof setInterval> | null = null;
let stopWatch: (() => void) | null = null;
let started = false;
/** Grows at every stop. Work that started before a stop drops its result. */
let gen = 0;
/** Toggles that wait for Webex. A list read does not overwrite the list while one runs. */
let pending = 0;

/** True in demo mode, and in the app with the SDK and the setting "Extended Webex features". */
export function favoritesAvailable(): boolean {
  return !isTauri || (sdkAvailable() && app.settings.bridge !== false && !!app.me);
}

/** The starred room ids. Empty when the feature is hidden. */
export function favoriteIds(): Set<string> {
  return favoritesAvailable() ? new Set(favorites.ids) : new Set();
}

export const isFavorite = (roomId: string): boolean => favoritesAvailable() && favorites.ids.includes(roomId);

function uiLog(msg: string) {
  if (!isTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg })).catch(() => {});
}

async function sdk() {
  return getSdk(await api.accessToken());
}

function put(roomId: string, on: boolean) {
  const has = favorites.ids.includes(roomId);
  if (on && !has) favorites.ids = [...favorites.ids, roomId];
  else if (!on && has) favorites.ids = favorites.ids.filter((id) => id !== roomId);
}

/** Reads the starred spaces from Webex. The old state stays when the call fails. */
export async function refreshFavorites() {
  if (!favoritesAvailable()) return;
  if (!isTauri) {
    const { demoFavorites } = await import("../mock/favorites");
    favorites.ids = demoFavorites();
    return;
  }
  const g = gen;
  try {
    const scan = await listFavorites(await sdk(), app.rooms.map((r) => r.id));
    if (!scan || g !== gen || pending > 0) return;
    urls.clear();
    for (const [id, url] of scan.urls) urls.set(id, url);
    favorites.ids = [...scan.ids];
  } catch (e) {
    reportFail("favorites", "The SDK did not start", e);
    uiLog(`[favorites] sdk failed ${String((e as Error)?.name ?? "Error").slice(0, 40)}`);
  }
}

/** Loads the favorites and listens for changes from other clients. */
export async function startFavorites() {
  if (started || !favoritesAvailable()) return;
  started = true;
  const g = gen;
  setFavoritesDebug(uiLog);
  await refreshFavorites();
  if (!isTauri || g !== gen) return;
  timer = setInterval(() => { void refreshFavorites(); }, REFRESH_MS);
  try {
    const s = await sdk();
    if (g !== gen) return;
    await connectMercury(s);
    if (g !== gen) return;
    stopWatch = watchFavorites(s, (n) => {
      const room = app.rooms.find((r) => restIdToUuid(r.id).toLowerCase() === n.roomUuid);
      if (room) put(room.id, n.on);
    });
  } catch { /* No SDK. The list stays as it is. */ }
}

/** Clears the state at logout. */
export function stopFavorites() {
  started = false;
  gen++;
  if (timer) clearInterval(timer);
  timer = null;
  stopWatch?.();
  stopWatch = null;
  urls.clear();
  favorites.ids = [];
}

/** Stars or unstars a space. The list changes at once and goes back when Webex refuses. */
export async function toggleFavorite(roomId: string) {
  if (!favoritesAvailable()) return;
  const on = !favorites.ids.includes(roomId);
  put(roomId, on);
  if (!isTauri) {
    const { setDemoFavorite } = await import("../mock/favorites");
    setDemoFavorite(roomId, on);
    return;
  }
  const g = gen;
  let ok = false;
  pending++;
  try { ok = await setFavorite(await sdk(), roomId, on, urls.get(roomId)); } catch { ok = false; } finally { pending--; }
  if (g !== gen) return;
  if (!ok) {
    // A newer toggle of the same space wins. Only an unchanged state goes back.
    if (favorites.ids.includes(roomId) === on) put(roomId, !on);
    notify(t(on ? "notice.favorites.addFail" : "notice.favorites.removeFail"));
  }
}
