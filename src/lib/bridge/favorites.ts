// Favorites through the Webex SDK. Webex marks a starred space with the tag FAVORITE on the conversation.
// The verbs favorite and unfavorite of the conversation plugin set and clear the tag.
// These functions take the SDK instance as a parameter. They never log tokens or message text.
// A failure returns null or false and never throws.
// Untested against the real service. The shapes follow internal-plugin-conversation 3.13.1.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { decodeRestId } from "./avatar";
import { waitForCatalog } from "./catalog";
import { restIdToUuid } from "./reactions";
import { reportFail, reportOk } from "./status";

type Any = any;

export const FAVORITE_TAG = "FAVORITE";
/** The list call reads one page. The service may cap this limit lower. Unconfirmed. */
const LIST_LIMIT = 1000;

/** A diagnostic sink for the UI log. It gets the stage and a short error text. */
let debug: (msg: string) => void = () => {};
export function setFavoritesDebug(f: (msg: string) => void) { debug = f; }

/** Writes one short line. It keeps the error name and the status. It drops the body, because it can hold content. */
export function failLine(scope: string, stage: string, e: Any): string {
  const status = e?.statusCode ?? e?.status ?? "";
  const name = String(e?.name ?? "Error").slice(0, 40);
  return `[${scope}] ${stage} failed ${name} ${status}`.trim();
}
function note(stage: string, e: Any) {
  debug(failLine("favorites", stage, e));
  reportFail(stage === "mercury connect" ? "live" : "favorites", "Step " + stage + " failed", e);
}

/** True when the tag list of a conversation holds FAVORITE. */
export function isFavoriteConversation(conv: Any): boolean {
  const tags = conv?.tags;
  return Array.isArray(tags) && tags.some((t) => typeof t === "string" && t.toUpperCase() === FAVORITE_TAG);
}

export interface FavoriteScan {
  /** Room ids of the starred spaces that rustyex knows. */
  ids: Set<string>;
  /** The conversation url by room id. The verbs use it, so no cluster lookup is needed. */
  urls: Map<string, string>;
}

/** Matches the conversations of the SDK to the REST ids of the room list. Unknown conversations are skipped. */
export function scanConversations(convs: Any[], roomIds: string[]): FavoriteScan {
  const byUuid = new Map<string, string>();
  for (const id of roomIds) byUuid.set(restIdToUuid(id).toLowerCase(), id);
  const out: FavoriteScan = { ids: new Set(), urls: new Map() };
  for (const c of convs) {
    const uuid = typeof c?.id === "string" ? c.id.toLowerCase() : null;
    const roomId = uuid ? byUuid.get(uuid) : undefined;
    if (!roomId) continue;
    if (typeof c.url === "string" && c.url) out.urls.set(roomId, c.url);
    if (isFavoriteConversation(c)) out.ids.add(roomId);
  }
  return out;
}

/** Registers the device when it is not registered. The verbs need the user id of the device. */
async function ready(sdk: Any) {
  await waitForCatalog(sdk);
  try { if (sdk.internal?.device && !sdk.internal.device.registered) await sdk.internal.device.register(); } catch (e) { note("device register", e); }
}

/** Reads the starred spaces. Null when the call fails, so the caller keeps its last state. */
export async function listFavorites(sdk: Any, roomIds: string[]): Promise<FavoriteScan | null> {
  try {
    await ready(sdk);
    // deferDecrypt skips the decryption of titles. The tags are plain text.
    const convs = await sdk.internal.conversation.list({ deferDecrypt: true, activitiesLimit: 0, participantsLimit: 0, conversationsLimit: LIST_LIMIT });
    if (!Array.isArray(convs)) { note("list", { name: "NotAList" }); return null; }
    reportOk("favorites");
    return scanConversations(convs, roomIds);
  } catch (e) {
    note("list", e);
    return null;
  }
}

/** The conversation reference that the verbs take. The activity needs the id. A known url saves the cluster lookup. */
export function conversationRef(roomId: string, url?: string | null): { id: string; url: string } | { id: string; cluster: string } | null {
  const id = decodeRestId(roomId);
  if (!id || id.type !== "ROOM") return null;
  return url ? { id: id.uuid, url } : { id: id.uuid, cluster: id.cluster };
}

/** Stars or unstars a space on the server. Returns true when the server took it. */
export async function setFavorite(sdk: Any, roomId: string, on: boolean, url?: string | null): Promise<boolean> {
  const ref = conversationRef(roomId, url);
  if (!ref) { note(on ? "favorite" : "unfavorite", { name: "BadRoomId" }); return false; }
  try {
    await ready(sdk);
    await sdk.internal.conversation[on ? "favorite" : "unfavorite"](ref);
    reportOk("favorites");
    return true;
  } catch (e) {
    note(on ? "favorite" : "unfavorite", e);
    return false;
  }
}

export interface FavoriteNote { roomUuid: string; on: boolean }

/** Reads a Mercury activity. Returns the change for a favorite or unfavorite verb, or null. */
export function favoriteNoteOf(event: Any): FavoriteNote | null {
  const act = event?.data?.activity ?? event?.activity ?? event;
  const verb = act?.verb;
  if (verb !== "favorite" && verb !== "unfavorite") return null;
  const uuid = act?.target?.id ?? act?.object?.id;
  return typeof uuid === "string" && uuid ? { roomUuid: uuid.toLowerCase(), on: verb === "favorite" } : null;
}

/** Opens the Mercury socket of the SDK when it is closed. The presence bridge does the same. */
export async function connectMercury(sdk: Any): Promise<boolean> {
  try {
    const m = sdk?.internal?.mercury;
    if (!m) { reportFail("live", "The SDK has no Mercury plugin"); return false; }
    if (!m.connected) await m.connect();
    reportOk("live");
    return true;
  } catch (e) {
    note("mercury connect", e);
    return false;
  }
}

/** Listens for favorite changes from other clients. Works while the Mercury socket of the SDK is open. */
export function watchFavorites(sdk: Any, onNote: (n: FavoriteNote) => void): () => void {
  const handler = (event: Any) => {
    try {
      const n = favoriteNoteOf(event);
      if (n) onNote(n);
    } catch { /* Ignore events that do not parse. */ }
  };
  try {
    sdk.internal.mercury.on("event:conversation.activity", handler);
  } catch {
    return () => {};
  }
  return () => {
    try { sdk.internal.mercury.off("event:conversation.activity", handler); } catch { /* Nothing to stop. */ }
  };
}
