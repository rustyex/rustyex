// Space avatars through the Webex SDK (SPC-19). The public REST API has no avatar for a space.
// The conversation service sends it encrypted. The SDK decrypts it with the KMS key of the space.
// These functions take the SDK instance as a parameter. They never log tokens.
// A failure returns null or false and never throws.
// Untested against the real service. The shapes below follow the SDK source (internal-plugin-conversation).
// The location of the general space id in the team data is not confirmed. The parser tries several places.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AvatarEntry } from "../api/avatars";
import { waitForCatalog } from "./catalog";
import { restIdToUuid } from "./reactions";
import { reportFail, reportOk } from "./status";

type Any = any;

/** A diagnostic sink for the UI log. It gets the stage and a short error text. It never gets a token. */
let debug: (msg: string) => void = () => {};
export function setAvatarDebug(f: (msg: string) => void) { debug = f; }
let debugCount = 0;
/** Writes at most 20 lines per run. The text drops anything after "Bearer" and keeps 160 characters. */
function note(stage: string, e: Any) {
  if (debugCount++ >= 20) return;
  const status = e?.statusCode ?? e?.status ?? "";
  const body = e?.body ? JSON.stringify(e.body).slice(0, 200) : "";
  const msg = (String(e?.message ?? e ?? "").split(/bearer/i)[0].replace(/\s+/g, " ").slice(0, 120) + " " + body).split(/bearer/i)[0];
  debug(`[avatar] ${stage} failed ${e?.name ?? ""} ${status} ${msg}`);
}
export function resetAvatarDebug() { debugCount = 0; }

/** Turns downloaded bytes into a small image as data URL. Null when the bytes are not an image. */
export type Shrink = (bytes: Uint8Array, mime: string) => Promise<string | null>;

export interface RestId { cluster: string; type: string; uuid: string }

/** Splits a REST id such as base64("ciscospark://us/ROOM/<uuid>") into cluster, type and uuid. */
export function decodeRestId(id: string): RestId | null {
  try {
    const b64 = id.replace(/-/g, "+").replace(/_/g, "/");
    const text = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const m = /^ciscospark:\/\/([^/]+)\/([A-Z_]+)\/([^/]+)$/.exec(text);
    return m ? { cluster: m[1], type: m[2], uuid: m[3] } : null;
  } catch {
    return null;
  }
}

/** Reads bytes from what the SDK download returns. That is a Blob, an ArrayBuffer or a Buffer. */
export async function toBytes(x: Any): Promise<Uint8Array | null> {
  try {
    if (!x) return null;
    if (x instanceof Uint8Array) return x;
    if (x instanceof ArrayBuffer) return new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    if (typeof x.arrayBuffer === "function") return new Uint8Array(await x.arrayBuffer());
    return null;
  } catch {
    return null;
  }
}

export interface ConversationInfo {
  /** The decrypted avatar file object of the conversation. Null when the space has no avatar. */
  avatar: { url: string; mimeType?: string } | null;
  /** The team data of the conversation. Null when the space has no team. */
  team: { url: string | null; generalUuid: string | null } | null;
}

/** Reads the avatar and the team data from a conversation object. */
export function parseConversation(conv: Any): ConversationInfo {
  // The avatar is a content object. Its image is the first item of files.items and carries the scr for decryption.
  // An older shape has url on the avatar itself.
  const raw = conv?.avatar;
  const a = raw?.files?.items?.[0] ?? raw;
  const avatar = a && typeof a.url === "string" && a.url ? a : null;
  if (raw && !avatar) note("avatar shape", { message: "keys " + Object.keys(raw).join(",") + " files " + (raw.files ? Object.keys(raw.files).join(",") : "none") });
  const t = conv?.team;
  let team: ConversationInfo["team"] = null;
  if (t && typeof t === "object") {
    const g = t.generalConversationUuid;
    team = { url: typeof t.url === "string" ? t.url : null, generalUuid: typeof g === "string" && g ? g : null };
  }
  return { avatar, team };
}

/** Reads the conversation of one space with the SDK. Null on any failure. */
export async function fetchConversation(sdk: Any, roomId: string): Promise<ConversationInfo | null> {
  const id = decodeRestId(roomId);
  if (!id || id.type !== "ROOM") return null;
  try {
    // The SDK maps the cluster of the REST id to the conversation service of that cluster. A space of another org can sit in another cluster.
    const conv = await sdk.internal.conversation.get({ id: id.uuid, cluster: id.cluster }, { activitiesLimit: 0 });
    if (!conv || typeof conv !== "object") { note("conversation.get", { message: "not an object " + typeof conv }); return null; }
    if (debugCount < 3) { debugCount++; debug(`[avatar] conversation ${typeof conv} ${typeof conv === "string" ? conv.slice(0, 120) : Object.keys(conv).sort().join(",").slice(0, 600)} avatar=${conv.avatar ? Object.keys(conv.avatar).join(",") : "none"} team=${conv.team ? Object.keys(conv.team).join(",") : "none"}`); }
    return parseConversation(conv);
  } catch (e) {
    note("conversation.get", e);
    reportFail("avatars", "Could not read the space", e);
    return null;
  }
}

/** Asks for the id of the general conversation of a team. The internal team object has generalConversationUuid. */
export async function fetchGeneralUuid(sdk: Any, team: NonNullable<ConversationInfo["team"]>): Promise<string | null> {
  if (team.generalUuid) return team.generalUuid;
  if (!team.url) return null;
  try {
    const res = await sdk.request({ uri: team.url });
    const g = res?.body?.generalConversationUuid;
    return typeof g === "string" && g ? g : null;
  } catch (e) {
    note("team request", e);
    return null;
  }
}

/** Downloads and decrypts the avatar file, then shrinks it. Null on any failure. */
export async function downloadAvatar(sdk: Any, avatar: NonNullable<ConversationInfo["avatar"]>, shrink: Shrink): Promise<string | null> {
  try {
    const file = await sdk.internal.conversation.download(avatar, { shouldNotAddExifData: true });
    const bytes = await toBytes(file);
    if (!bytes || bytes.length === 0) return null;
    const mime = (typeof file?.type === "string" && file.type) || avatar.mimeType || "image/png";
    return await shrink(bytes, mime);
  } catch (e) {
    note("download", e);
    reportFail("avatars", "Could not load the image", e);
    return null;
  }
}

export interface AvatarSyncDeps {
  sdk: Any;
  /** The spaces to check. Direct spaces have no space avatar. */
  rooms: { id: string; teamId: string | null; isDirect: boolean }[];
  /** The avatars on disk, by room id. */
  cached: Map<string, AvatarEntry>;
  shrink: Shrink;
  put: (entry: AvatarEntry) => Promise<void>;
  remove: (roomId: string) => Promise<void>;
  /** A new avatar, or null when the space lost its avatar. */
  onAvatar: (roomId: string, dataUrl: string | null) => void;
  /** The space with this uuid is the General space of the team. */
  onGeneral: (teamId: string, uuid: string) => void;
  stopped: () => boolean;
}

export interface AvatarSyncResult { checked: number; updated: number; removed: number; failed: number }

const PARALLEL = 3;

/** Checks the avatar of every space. A cached avatar with the same url stays. Other avatars load again. */
export async function syncAvatars(d: AvatarSyncDeps): Promise<AvatarSyncResult> {
  const out: AvatarSyncResult = { checked: 0, updated: 0, removed: 0, failed: 0 };
  // The cluster map needs the service catalog after login. Without it every lookup fails.
  await waitForCatalog(d.sdk);
  // The conversation service wants a registered device.
  try { if (d.sdk.internal?.device && !d.sdk.internal.device.registered) await d.sdk.internal.device.register(); } catch (e) { note("device register", e); }
  const list = d.rooms.filter((r) => !r.isDirect);
  const teams = new Map<string, Promise<void>>();
  const learnTeam = (teamId: string, team: NonNullable<ConversationInfo["team"]>) => {
    if (teams.has(teamId)) return;
    teams.set(teamId, fetchGeneralUuid(d.sdk, team).then((u) => { if (u && !d.stopped()) d.onGeneral(teamId, restIdToUuid(u)); }));
  };
  let next = 0;
  const worker = async () => {
    while (!d.stopped() && next < list.length) {
      const room = list[next++];
      const info = await fetchConversation(d.sdk, room.id);
      out.checked++;
      if (!info) { out.failed++; continue; }
      if (room.teamId && info.team) learnTeam(room.teamId, info.team);
      const old = d.cached.get(room.id);
      if (!info.avatar) {
        if (old) {
          await d.remove(room.id).catch(() => {});
          d.cached.delete(room.id);
          if (!d.stopped()) d.onAvatar(room.id, null);
          out.removed++;
        }
        continue;
      }
      if (old && old.url === info.avatar.url) continue;
      const dataUrl = await downloadAvatar(d.sdk, info.avatar, d.shrink);
      if (!dataUrl) { out.failed++; continue; }
      const entry = { roomId: room.id, url: info.avatar.url, dataUrl };
      await d.put(entry).catch(() => {});
      d.cached.set(room.id, entry);
      if (!d.stopped()) d.onAvatar(room.id, dataUrl);
      out.updated++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, worker));
  await Promise.all(teams.values());
  // A partial failure keeps its reason visible. Only a run without failures counts as success.
  if (out.checked > 0 && out.failed === 0) reportOk("avatars");
  else if (out.failed > 0) reportFail("avatars", out.failed + " of " + out.checked + " spaces failed");
  return out;
}
