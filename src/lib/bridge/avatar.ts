// Space avatars through the Webex SDK (SPC-19). The public REST API has no avatar for a space.
// The conversation service sends it encrypted. The SDK decrypts it with the KMS key of the space.
// These functions take the SDK instance as a parameter. They never log tokens.
// A failure returns null or false and never throws.
// Untested against the real service. The shapes below follow the SDK source (internal-plugin-conversation).
// The location of the general space id in the team data is not confirmed. The parser tries several places.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AvatarEntry } from "../api/avatars";
import { restIdToUuid } from "./reactions";

type Any = any;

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
  const a = conv?.avatar;
  const avatar = a && typeof a.url === "string" && a.url ? a : null;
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
    const conv = await sdk.internal.conversation.get({ id: id.uuid, cluster: id.cluster }, { activitiesLimit: 0 });
    return conv ? parseConversation(conv) : null;
  } catch {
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
  } catch {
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
  } catch {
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
  return out;
}
