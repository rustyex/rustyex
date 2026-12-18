// Avatars of spaces (SPC-19). The disk cache shows at once. The Webex SDK refreshes it in the background.
// The SDK also names the General space of each team. Without the SDK the title rule of spaceTitle.ts stays.
import { api, isTauri } from "../api";
import type { AvatarEntry } from "../api/avatars";
import { resetAvatarDebug, setAvatarDebug, syncAvatars } from "../bridge/avatar";
import { getSdk } from "../bridge/sdk";
import { shrinkToPng } from "../bridge/shrink";
import { reportFail } from "../bridge/status";
import type { RoomView } from "../types";
import { app } from "./core.svelte";
import { generalRoomOf, setGeneralLookup } from "./spaceTitle";

/** Avatar images as data URLs by room id, and the General space uuid by team id. */
export const avatars = $state<{ byRoom: Record<string, string>; generalByTeam: Record<string, string> }>({ byRoom: {}, generalByTeam: {} });

setGeneralLookup((teamId) => avatars.generalByTeam[teamId]);

let loaded = false;
let running = false;
let stopped = false;
const cached = new Map<string, AvatarEntry>();

/** The image for a space. The set avatar comes first, then the field of the API. */
export function roomAvatar(room: Pick<RoomView, "id" | "avatar">): string | null {
  return avatars.byRoom[room.id] ?? room.avatar ?? null;
}

/** The image for a team. It is the avatar of the General space. Null when that space has none. */
export function teamAvatar(teamId: string | null | undefined): string | null {
  if (!teamId) return null;
  const general = generalRoomOf(app.rooms, teamId);
  return general ? (avatars.byRoom[general.id] ?? null) : null;
}

/** Writes a line to the UI log in Tauri. */
function uiLog(msg: string) {
  if (!isTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg })).catch(() => {});
}

function bridgeEnabled(): boolean {
  return app.settings.bridge !== false;
}

/** Loads the cache from disk. In demo mode it also sets the General spaces of the demo teams. */
async function loadCache() {
  if (loaded) return;
  loaded = true;
  stopped = false;
  try {
    for (const e of await api.avatarCacheList()) {
      cached.set(e.roomId, e);
      avatars.byRoom[e.roomId] = e.dataUrl;
    }
  } catch { /* no cache, no avatars */ }
  if (!isTauri) {
    const { DEMO_GENERAL } = await import("../mock/avatars");
    for (const [teamId, roomId] of Object.entries(DEMO_GENERAL)) avatars.generalByTeam[teamId] = roomId;
  }
}

/** Shows the cached avatars and starts the SDK check. The check does nothing without the SDK. */
export async function startAvatars() {
  await loadCache();
  if (!isTauri || !bridgeEnabled() || running || stopped) return;
  running = true;
  setAvatarDebug(uiLog);
  resetAvatarDebug();
  uiLog(`[avatar] start rooms=${app.rooms.length}`);
  try {
    const sdk = await getSdk(await api.accessToken());
    uiLog("[avatar] sdk ready");
    const res = await syncAvatars({
      sdk,
      rooms: app.rooms.map((r) => ({ id: r.id, teamId: r.teamId, isDirect: r.isDirect })),
      cached,
      shrink: shrinkToPng,
      put: (e) => api.avatarCachePut(e),
      remove: (id) => api.avatarCacheRemove(id),
      onAvatar: (id, url) => { if (url) avatars.byRoom[id] = url; else delete avatars.byRoom[id]; },
      onGeneral: (teamId, uuid) => { avatars.generalByTeam[teamId] = uuid; },
      stopped: () => stopped,
    });
    uiLog(`[avatar] done checked=${res.checked} updated=${res.updated} removed=${res.removed} failed=${res.failed} general=${Object.keys(avatars.generalByTeam).length}`);
  } catch (e) {
    // No SDK file or no session. The initials and the title rule stay.
    reportFail("avatars", "The SDK did not start", e);
    uiLog(`[avatar] no sdk ${String((e as Error)?.name ?? "")} ${String((e as Error)?.message ?? "").split(/bearer/i)[0].slice(0, 160)}`);
  }
  finally { running = false; }
}

/** Clears the state at logout. */
export function stopAvatars() {
  stopped = true;
  loaded = false;
  cached.clear();
  avatars.byRoom = {};
  avatars.generalByTeam = {};
}
