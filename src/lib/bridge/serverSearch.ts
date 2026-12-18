// Server side search through the Webex SDK. The internal search plugin sends the query encrypted with a
// KMS key of the user to the search service and returns decrypted activities.
// The first search binds a new search key to the account. The device keeps its url.
// These functions take the SDK instance as a parameter. They never log tokens, queries or message text.
// A failure returns null and never throws.
// Untested against the real service. The shapes follow internal-plugin-search 3.13.1.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { MessageView, SearchHit } from "../types";
import { decodeRestId } from "./avatar";
import { waitForCatalog } from "./catalog";
import { failLine } from "./favorites";
import { hydraId } from "./flags";
import { restIdToUuid } from "./reactions";
import { reportFail, reportOk } from "./status";

type Any = any;

/** The number of activities to ask for. */
export const SERVER_LIMIT = 50;

let debug: (msg: string) => void = () => {};
export function setServerSearchDebug(f: (msg: string) => void) { debug = f; }

/** A known space that a result may belong to. */
export interface KnownRoom { id: string; title: string }

const SNIPPET = 140;

function snippetOf(text: string, query: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const low = flat.toLowerCase();
  const i = words.map((w) => low.indexOf(w)).filter((n) => n >= 0).sort((a, b) => a - b)[0] ?? 0;
  const from = Math.max(0, i - 40);
  return (from > 0 ? "..." : "") + flat.slice(from, from + SNIPPET);
}

/** Turns search activities into hits. It keeps posts and shares in known spaces only. */
export function activitiesToHits(acts: Any[], rooms: KnownRoom[], myId: string, query: string): SearchHit[] {
  const byUuid = new Map<string, KnownRoom>();
  for (const r of rooms) byUuid.set(restIdToUuid(r.id).toLowerCase(), r);
  const me = restIdToUuid(myId).toLowerCase();
  const out: SearchHit[] = [];
  const seen = new Set<string>();
  for (const a of Array.isArray(acts) ? acts : []) {
    if (a?.verb !== "post" && a?.verb !== "share") continue;
    const uuid = typeof a?.id === "string" ? a.id.toLowerCase() : "";
    const roomUuid = typeof a?.target?.id === "string" ? a.target.id.toLowerCase() : "";
    const room = byUuid.get(roomUuid);
    if (!uuid || !room || seen.has(uuid)) continue;
    seen.add(uuid);
    const cluster = decodeRestId(room.id)?.cluster ?? "us";
    const text = typeof a?.object?.displayName === "string" ? a.object.displayName : "";
    const html = typeof a?.object?.content === "string" ? a.object.content : null;
    const actorUuid = typeof a?.actor?.id === "string" ? a.actor.id.toLowerCase() : "";
    const parent = a?.parent?.type === "reply" && typeof a.parent.id === "string" && a.parent.id ? hydraId(cluster, "MESSAGE", a.parent.id) : null;
    const message: MessageView = {
      id: hydraId(cluster, "MESSAGE", uuid),
      roomId: room.id,
      parentId: parent,
      authorId: actorUuid ? hydraId(cluster, "PEOPLE", actorUuid) : "",
      authorName: String(a?.actor?.displayName ?? a?.actor?.emailAddress ?? ""),
      authorAvatar: null,
      text,
      html,
      files: [],
      created: typeof a?.published === "string" ? a.published : new Date(0).toISOString(),
      edited: false,
      isMine: !!actorUuid && actorUuid === me,
      replyCount: 0,
      mentionsMe: false,
      threadUnread: 0,
      lastReplyAt: null,
      lastReplyAuthor: null,
      lastReplyPreview: null,
      replyAuthors: [],
      parentAuthor: null,
      parentPreview: null,
    };
    out.push({ message, roomTitle: room.title, snippet: snippetOf(text, query) });
  }
  return out;
}

/** The uuid inside a REST id, in lower case. Other ids come back as they are. */
export function idKey(id: string): string {
  try {
    const b64 = id.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
    const m = /^ciscospark:\/\/[^/]+\/[A-Z_]+\/([0-9a-fA-F-]{36})$/.exec(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)));
    return m ? m[1].toLowerCase() : id;
  } catch {
    return id;
  }
}

/** The key that two copies of one message share. Local and server ids can differ in their base64 form. */
export const hitKey = (h: SearchHit): string => idKey(h.message.id);

/** Adds the server hits that the local hits lack. The local hits stay first and keep their order.
 * It returns the merged list and the ids of the added hits. */
export function mergeHits(local: SearchHit[], server: SearchHit[]): { hits: SearchHit[]; added: Set<string> } {
  const keys = new Set(local.map(hitKey));
  const added = new Set<string>();
  const extra: SearchHit[] = [];
  for (const h of server) {
    const k = hitKey(h);
    if (keys.has(k)) continue;
    keys.add(k);
    extra.push(h);
    added.add(h.message.id);
  }
  extra.sort((a, b) => b.message.created.localeCompare(a.message.created));
  return { hits: [...local, ...extra], added };
}

/** True when the SDK has the search plugin. */
export const hasServerSearch = (sdk: Any): boolean => typeof sdk?.internal?.search?.search === "function";

/** Searches the server. Null when the plugin is missing or the call fails. */
export async function searchServer(sdk: Any, query: string, rooms: KnownRoom[], myId: string): Promise<SearchHit[] | null> {
  const q = query.trim();
  if (!q) return [];
  if (!hasServerSearch(sdk)) { debug("[search] server failed NoSearchPlugin"); reportFail("serverSearch", "The SDK lacks the search plugin"); return null; }
  try {
    await waitForCatalog(sdk);
    try { if (sdk.internal?.device && !sdk.internal.device.registered) await sdk.internal.device.register(); } catch (e) { debug(failLine("search", "device register", e)); }
    // The plugin changes the object it gets and replaces the query with ciphertext. A new object each time keeps that local.
    const acts = await sdk.internal.search.search({ query: q, limit: SERVER_LIMIT, includeRemoteClusterReferences: true });
    if (!Array.isArray(acts)) { debug("[search] server failed NotAList"); reportFail("serverSearch", "The answer was not a list"); return null; }
    reportOk("serverSearch");
    return activitiesToHits(acts, rooms, myId, q);
  } catch (e) {
    debug(failLine("search", "server", e));
    reportFail("serverSearch", "The search failed", e);
    return null;
  }
}
