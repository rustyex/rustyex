// Reactions and read receipts through the Webex SDK (S09). These functions take the SDK instance as a parameter.
// They never log tokens. A failure returns null or false and never throws.
// Unconfirmed. The shape of the reaction summary that Webex returns. The parser accepts several shapes.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ReactionView, SeenView } from "../types";
import { conversationServiceUrl } from "./catalog";
import { reportFail, reportOk } from "./status";

type Any = any;

/** Webex knows seven reactions. The key is the name that the SDK sends. */
export const REACTIONS = [
  { name: "thumbsup", emoji: "👍", label: "Like" },
  { name: "heart", emoji: "❤️", label: "Love" },
  { name: "celebrate", emoji: "🎉", label: "Celebrate" },
  { name: "haha", emoji: "😂", label: "Haha" },
  { name: "smiley", emoji: "🙂", label: "Smile" },
  { name: "confused", emoji: "😕", label: "Confused" },
  { name: "sad", emoji: "😢", label: "Sad" },
] as const;

export const QUICK_REACTIONS: string[] = REACTIONS.map((r) => r.emoji);
const NAME_BY_EMOJI = new Map<string, string>(REACTIONS.map((r) => [r.emoji, r.name]));
const EMOJI_BY_NAME = new Map<string, string>(REACTIONS.map((r) => [r.name, r.emoji]));

export const reactionName = (emoji: string): string | null => NAME_BY_EMOJI.get(emoji) ?? null;

/** Adds my reaction to the list, or removes it when it is there. Returns a new list. */
export function toggleList(list: ReactionView[], emoji: string, myId: string, now: number): ReactionView[] {
  const has = list.some((r) => r.emoji === emoji && r.personId === myId);
  if (has) return list.filter((r) => !(r.emoji === emoji && r.personId === myId));
  return [...list, { emoji, personId: myId, created: now }];
}

/** Decodes a REST id such as base64("ciscospark://us/MESSAGE/<uuid>") to the uuid of the SDK. A uuid stays as it is. */
export function restIdToUuid(id: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id)) return id;
  try {
    const b64 = id.replace(/-/g, "+").replace(/_/g, "/");
    const text = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const last = text.split("/").pop();
    return last && last.length > 0 ? last : id;
  } catch {
    return id;
  }
}

function countOf(v: Any): number {
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    if (typeof v.count === "number") return v.count;
    if (typeof v.total === "number") return v.total;
    if (Array.isArray(v)) return v.length;
  }
  return 0;
}

/** Collects the reaction names of one summary object. It looks at the object and its nested objects. */
function collect(obj: Any, out: Map<string, { count: number; id: string | null }>, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 4) return;
  for (const [key, val] of Object.entries(obj)) {
    if (EMOJI_BY_NAME.has(key)) {
      const prev = out.get(key);
      const own = typeof (val as Any)?.id === "string" ? ((val as Any).id as string) : null;
      out.set(key, { count: Math.max(prev?.count ?? 0, countOf(val)), id: prev?.id ?? own });
    } else if (key === "displayName" && typeof val === "string" && EMOJI_BY_NAME.has(val)) {
      const prev = out.get(val);
      out.set(val, { count: Math.max(prev?.count ?? 0, 1), id: prev?.id ?? (typeof obj.id === "string" ? obj.id : null) });
    } else if (val && typeof val === "object") collect(val, out, depth + 1);
  }
}

/**
 * Turns the summary children of one message into reactions.
 * "reactionSelfSummary" holds my reactions. "reactionSummary" holds the totals.
 * People that the summary does not name get ids that start with "unknown:".
 */
/** Turns a person uuid of the conversation service into the REST person id. */
export function uuidToPersonId(uuid: string): string {
  return btoa("ciscospark://us/PEOPLE/" + uuid).replace(/=+$/, "");
}

/**
 * Reads the named reactions of a summary. Webex sends object.reactions with displayName and users.
 * Each user has the uuid of the person and the time of the reaction. Null when no summary has this shape.
 */
export function parseNamedReactions(children: Any[], myId: string): ReactionView[] | null {
  const summary = (children ?? []).find((c) => c?.type === "reactionSummary");
  const list = summary?.activity?.object?.reactions ?? summary?.object?.reactions;
  if (!Array.isArray(list)) return null;
  const out: ReactionView[] = [];
  for (const r of list) {
    const emoji = EMOJI_BY_NAME.get(r?.displayName);
    if (!emoji || !Array.isArray(r?.users)) continue;
    for (const u of r.users) {
      if (typeof u?.id !== "string") continue;
      const personId = uuidToPersonId(u.id);
      const at = typeof u.published === "string" ? Date.parse(u.published) : NaN;
      out.push({ emoji, personId: personId === myId ? myId : personId, created: Number.isNaN(at) ? 0 : at });
    }
  }
  return out;
}

export function parseReactionSummary(children: Any[], myId: string, now: number): ReactionView[] {
  const named = parseNamedReactions(children, myId);
  if (named) return named;
  const totals = new Map<string, { count: number; id: string | null }>();
  const mine = new Map<string, { count: number; id: string | null }>();
  for (const child of children ?? []) {
    collect(child, child?.type === "reactionSelfSummary" ? mine : totals);
  }
  const out: ReactionView[] = [];
  for (const r of REACTIONS) {
    const t = totals.get(r.name)?.count ?? 0;
    const isMine = (mine.get(r.name)?.count ?? 0) > 0;
    const count = Math.max(t, isMine ? 1 : 0);
    if (count === 0) continue;
    if (isMine) out.push({ emoji: r.emoji, personId: myId, created: now });
    for (let i = isMine ? 1 : 0; i < count; i++) out.push({ emoji: r.emoji, personId: "unknown:" + i, created: now + i });
  }
  return out;
}

const convoCache = new Map<string, Promise<Any>>();


/** Loads the conversation object of a space. The reaction calls need its encryption key. */
async function conversationOf(sdk: Any, roomId: string): Promise<Any> {
  const uuid = restIdToUuid(roomId);
  let p = convoCache.get(uuid);
  if (!p) {
    p = (async () => {
      const base = await conversationServiceUrl(sdk);
      if (!base) throw new Error("conversation service url missing");
      return sdk.internal.conversation.get({ url: base + "/conversations/" + uuid }, { activitiesLimit: 0, participantsLimit: 0 });
    })();
    convoCache.set(uuid, p);
    p.catch(() => convoCache.delete(uuid));
  }
  return p;
}

async function summaryChildren(sdk: Any, roomId: string, messageId: string): Promise<Any[]> {
  const convo = await conversationOf(sdk, roomId);
  const url: string = sdk.internal.conversation.getConvoUrl(convo);
  return sdk.internal.conversation.getReactionSummaryByParentId(url, restIdToUuid(messageId), { activityType: "reactionSummary", includeChildren: true });
}

/** Reads the reactions of one message. Returns null when the SDK fails. */
export async function fetchReactions(sdk: Any, roomId: string, messageId: string, myId: string, now = Date.now()): Promise<ReactionView[] | null> {
  try {
    const list = parseReactionSummary(await summaryChildren(sdk, roomId, messageId), myId, now);
    reportOk("reactions");
    return list;
  } catch (e) {
    reportFail("reactions", "Could not read reactions", e);
    return null;
  }
}

/** Remembers the activity of my reaction, so that a later removal finds it. */
const mineActivity = new Map<string, string>();

/** Adds or removes my reaction. Returns true when Webex accepted it. recipientId is the other person of a direct space. */
export async function sendReaction(sdk: Any, roomId: string, messageId: string, emoji: string, add: boolean, myId: string, recipientId?: string | null): Promise<boolean> {
  const name = reactionName(emoji);
  if (!name) return false;
  const key = messageId + "|" + emoji;
  try {
    const convo = await conversationOf(sdk, roomId);
    const conv = sdk.internal.conversation;
    if (add) {
      const act = await conv.addReaction(convo, name, { id: restIdToUuid(messageId) }, undefined, recipientId ?? undefined);
      if (typeof act?.id === "string") mineActivity.set(key, act.id);
      reportOk("reactions");
      return true;
    }
    let id = mineActivity.get(key) ?? null;
    if (!id) {
      const own = new Map<string, { count: number; id: string | null }>();
      for (const child of await summaryChildren(sdk, roomId, messageId)) if (child?.type === "reactionSelfSummary") collect(child, own);
      id = own.get(name)?.id ?? null;
    }
    if (!id) { reportFail("reactions", "My reaction was not found"); return false; }
    await conv.deleteReaction(convo, id, undefined, recipientId ?? undefined);
    mineActivity.delete(key);
    reportOk("reactions");
    return true;
  } catch (e) {
    reportFail("reactions", "Could not change the reaction", e);
    return false;
  }
}

/** Reads the read receipts of a space with memberships.listWithReadStatus. Returns null when the SDK fails. */
export async function fetchSeenBy(sdk: Any, roomId: string, myId: string): Promise<SeenView[] | null> {
  try {
    const res = await sdk.memberships.listWithReadStatus({ roomId });
    const items: Any[] = res?.items ?? (Array.isArray(res) ? res : []);
    const rows: SeenView[] = [];
    for (const m of items) {
      if (typeof m?.personId !== "string" || m.personId === myId) continue;
      const at = typeof m.lastSeenDate === "string" ? Date.parse(m.lastSeenDate) : NaN;
      rows.push({ personId: m.personId, lastSeenId: typeof m.lastSeenId === "string" ? m.lastSeenId : null, lastSeenAt: Number.isNaN(at) ? null : at });
    }
    reportOk("reactions");
    return rows;
  } catch (e) {
    reportFail("reactions", "Could not read the read receipts", e);
    return null;
  }
}

export interface ActivityNote {
  kind: "reaction" | "acknowledge";
  /** Uuid of the conversation. Compare it with restIdToUuid(roomId). */
  roomUuid: string;
}

/** Listens to Mercury for new reactions and acknowledges. Returns a function that stops it. */
export function watchActivity(sdk: Any, onNote: (n: ActivityNote) => void): () => void {
  const handler = (event: Any) => {
    try {
      const act = event?.data?.activity ?? event?.activity ?? event;
      const roomUuid: unknown = act?.target?.id;
      if (typeof roomUuid !== "string") return;
      if (act?.verb === "acknowledge") onNote({ kind: "acknowledge", roomUuid });
      else if (act?.object?.objectType === "reaction2" || act?.parent?.type === "reaction" || (act?.verb === "delete" && act?.object?.objectType === "activity")) onNote({ kind: "reaction", roomUuid });
    } catch {
      /* Ignore events that do not parse. */
    }
  };
  try {
    sdk.internal.mercury.on("event:conversation.activity", handler);
  } catch {
    return () => {};
  }
  return () => {
    try {
      sdk.internal.mercury.off("event:conversation.activity", handler);
    } catch {
      /* Nothing to stop. */
    }
  };
}
