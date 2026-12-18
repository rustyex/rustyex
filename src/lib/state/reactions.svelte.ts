// State of reactions and read receipts. The addons read it. It loads a space once, on first use.
import { api, isTauri } from "../api";
import { t } from "../i18n.svelte";
import { getSdk } from "../bridge/sdk";
import { sdkAvailable } from "../calls/availability";
import { reportFail } from "../bridge/status";
import { fetchReactions, fetchSeenBy, restIdToUuid, sendReaction, toggleList, watchActivity } from "../bridge/reactions";
import type { MessageView, ReactionSummary, ReactionView, SeenView } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { untrack } from "svelte";
import { groupByMessage, NO_REACTIONS } from "./reactionIndex";

export const rx: { byRoom: Record<string, ReactionSummary[]>; seen: Record<string, SeenView[]> } = $state({ byRoom: {}, seen: {} });

const started = new Set<string>();
let stopWatch: (() => void) | null = null;
/** Messages per space that the bridge reads from Webex at start. */
const PULL_LIMIT = 40;

/** True in demo mode, and in the app when the setting "Extended Webex features" is on. */
export function reactionsAvailable(): boolean {
  return !isTauri || (sdkAvailable() && app.settings.bridge !== false && !!app.me);
}

async function sdk() {
  return getSdk(await api.accessToken());
}

export async function reloadRoom(roomId: string) {
  try {
    const [reactions, seen] = await Promise.all([api.reactionsFor(roomId), api.seenByFor(roomId)]);
    rx.byRoom[roomId] = reactions;
    rx.seen[roomId] = seen;
  } catch {
    /* The cache read failed. The old data stays. */
  }
}

/** Reads reactions and read receipts of a space from Webex and stores them in the core. */
async function pullRoom(roomId: string) {
  const me = app.me?.id;
  if (!isTauri || !me || app.settings.bridge === false) return;
  let s: Awaited<ReturnType<typeof sdk>>;
  try {
    s = await sdk();
  } catch (e) {
    // Without the SDK rustyex shows what the cache holds.
    reportFail("reactions", "The SDK did not start", e);
    return;
  }
  try {
    const ids = (app.messages[roomId] ?? []).filter((m) => !m.parentId).slice(-PULL_LIMIT).map((m) => m.id);
    const rows = await fetchSeenBy(s, roomId, me);
    if (rows) await api.storeSeenBy(roomId, rows);
    if (rows) {
      // Counts only. No ids, names or dates go to the log.
      const known = new Set((app.messages[roomId] ?? []).map((m) => m.id));
      const withId = rows.filter((r) => r.lastSeenId).length;
      const matched = rows.filter((r) => r.lastSeenId && known.has(r.lastSeenId)).length;
      const dated = rows.filter((r) => r.lastSeenAt !== null).length;
      void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg: `[seen] readers ${rows.length} withId ${withId} matched ${matched} dated ${dated}` })).catch(() => {});
    }
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const list = await fetchReactions(s, roomId, id, me);
        if (list) await api.storeReactions(id, list);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    await reloadRoom(roomId);
  } catch {
    // A cache write failed. The bridge functions report their own failures.
  }
}

function startWatch() {
  if (stopWatch || !isTauri) return;
  void sdk().then((s) => {
    if (stopWatch) return;
    stopWatch = watchActivity(s, (n) => {
      const room = app.rooms.find((r) => restIdToUuid(r.id) === n.roomUuid);
      if (room && started.has(room.id)) void pullRoom(room.id);
    });
  }).catch(() => {});
}

/** Loads the reactions of a space once. Safe to call from every message. */
export function ensureRoom(roomId: string) {
  if (started.has(roomId) || !reactionsAvailable()) return;
  started.add(roomId);
  void reloadRoom(roomId).then(() => pullRoom(roomId));
  startWatch();
}

/** Stops the Mercury listener. The next space load starts it again. */
export function stopReactions() {
  stopWatch?.();
  stopWatch = null;
  started.clear();
}

/** The reactions of one message as a list. Stored times stay. An unnamed person has no time, so it gets zero. */
function listOf(messageId: string, roomId: string): ReactionView[] {
  const out: ReactionView[] = [];
  for (const s of rx.byRoom[roomId] ?? []) {
    if (s.messageId !== messageId) continue;
    const named = s.personIds.length;
    s.personIds.forEach((id, i) => out.push({ emoji: s.emoji, personId: id, created: s.times?.[i] ?? 0 }));
    for (let i = named; i < s.count; i++) out.push({ emoji: s.emoji, personId: "unknown:" + i, created: 0 });
  }
  return out;
}

/** Pills by message id, per list of a space. A write replaces the whole list, so a new list gets a new index. */
const pillIndex = new WeakMap<ReactionSummary[], Map<string, ReactionSummary[]>>();

/**
 * Reaction pills of one message. The caller depends only on the list of the space.
 * The index is built without tracking, so a message does not depend on every pill of the space.
 */
export function reactionsOf(message: MessageView): ReactionSummary[] {
  const list = rx.byRoom[message.roomId];
  if (!list) return NO_REACTIONS;
  const idx = untrack(() => {
    let built = pillIndex.get(list);
    if (!built) {
      built = groupByMessage(list);
      pillIndex.set(list, built);
    }
    return built;
  });
  return idx.get(message.id) ?? NO_REACTIONS;
}

/** The id of the other person in a direct space. Webex wants it for reactions there. */
function recipientOf(roomId: string): string | null {
  const room = app.rooms.find((r) => r.id === roomId);
  return room?.isDirect ? room.personId : null;
}

/** Adds my reaction to a message or removes it. The pill changes at once. A failure restores the old state. */
export async function toggleReaction(message: MessageView, emoji: string) {
  const me = app.me?.id;
  if (!me || !reactionsAvailable()) return;
  const roomId = message.roomId;
  const before = listOf(message.id, roomId);
  const add = !before.some((r) => r.emoji === emoji && r.personId === me);
  const after = toggleList(before, emoji, me, Date.now());
  const keep = (rx.byRoom[roomId] ?? []).filter((s) => s.messageId !== message.id);
  const fold = (list: ReactionView[]): ReactionSummary[] => {
    const out: ReactionSummary[] = [];
    for (const r of list) {
      const s = out.find((x) => x.emoji === r.emoji);
      const named = !r.personId.startsWith("unknown:");
      if (s) { s.count += 1; s.mine ||= r.personId === me; if (named) { s.personIds.push(r.personId); s.times.push(r.created); } }
      else out.push({ messageId: message.id, emoji: r.emoji, count: 1, personIds: named ? [r.personId] : [], times: named ? [r.created] : [], mine: r.personId === me });
    }
    return out;
  };
  rx.byRoom[roomId] = [...keep, ...fold(after)];
  try {
    if (isTauri) {
      const ok = await sendReaction(await sdk(), roomId, message.id, emoji, add, me, recipientOf(roomId));
      if (!ok) throw new Error(t("notice.reactions.refused"));
    }
    await api.storeReactions(message.id, after);
  } catch (e) {
    rx.byRoom[roomId] = [...keep, ...fold(before)];
    notify(t("notice.reactions.fail", { error: errText(e) }));
  }
}
