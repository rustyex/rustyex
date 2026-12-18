// "Remind me if nobody replies" and the Unanswered list. Pure logic. Everything stays on this computer.

export interface Watch {
  /** Id of the sent message. */
  id: string;
  roomId: string;
  /** Id of the thread root when the message is a thread reply. */
  threadId: string | null;
  roomTitle: string;
  text: string;
  sentAt: string;
  dueAt: string;
}

/** The part of a message that the checks read. */
export interface MsgLike {
  id: string;
  parentId: string | null;
  isMine: boolean;
  created: string;
  text: string;
}

export const MAX_WATCHES = 50;

export interface NoReplyPreset { id: string; label: string; at: Date }

/** The times of the menu. */
export function noReplyPresets(now: Date = new Date()): NoReplyPreset[] {
  const plus = (min: number) => new Date(now.getTime() + min * 60_000);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [
    { id: "1h", label: "In 1 hour", at: plus(60) },
    { id: "4h", label: "In 4 hours", at: plus(240) },
    { id: "tomorrow", label: "Tomorrow at 9:00", at: tomorrow },
    { id: "2d", label: "In 2 days", at: plus(2 * 24 * 60) },
  ];
}

export function makeWatch(m: { id: string; roomId: string; parentId: string | null; text: string; created: string }, roomTitle: string, dueAt: Date): Watch {
  const text = m.text.replace(/\s+/g, " ").trim();
  return { id: m.id, roomId: m.roomId, threadId: m.parentId, roomTitle, text: text.length > 140 ? text.slice(0, 139) + "…" : text, sentAt: m.created, dueAt: dueAt.toISOString() };
}

/** Adds a watch, or replaces the one with the same message id. The oldest watches go when the list is full. */
export function addWatch(list: Watch[], w: Watch): Watch[] {
  return [...list.filter((x) => x.id !== w.id), w].slice(-MAX_WATCHES);
}

export const removeWatch = (list: Watch[], id: string): Watch[] => list.filter((w) => w.id !== id);

export const dueWatches = (list: Watch[], now: Date): Watch[] => list.filter((w) => new Date(w.dueAt).getTime() <= now.getTime());

/** True when someone else wrote in the thread or the space after the message. */
export function hasReply(m: { id: string; threadId: string | null; sentAt: string }, messages: MsgLike[]): boolean {
  return messages.some((x) => {
    if (x.isMine || x.id === m.id || x.created <= m.sentAt) return false;
    if (m.threadId) return x.parentId === m.threadId;
    return true;
  });
}

/** Watches that a new incoming message answers. */
export function answeredBy(list: Watch[], incoming: { roomId: string; parentId: string | null; isMine: boolean; created: string }): Watch[] {
  if (incoming.isMine) return [];
  return list.filter((w) => w.roomId === incoming.roomId && incoming.created > w.sentAt && (w.threadId ? incoming.parentId === w.threadId : true));
}

/** A question mark in the text, outside code and links. */
export function looksLikeQuestion(text: string): boolean {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\bhttps?:\/\/\S+/g, " ")
    .replace(/^>.*$/gm, " ");
  return plain.includes("?");
}

export interface Unanswered<T extends MsgLike = MsgLike> {
  message: T;
  roomId: string;
  roomTitle: string;
}

export const UNANSWERED_MIN_AGE_MS = 10 * 60_000;
export const UNANSWERED_MAX_AGE_DAYS = 14;

/** My messages with a question that nobody answered. Newest first. messages must include thread replies. */
export function unansweredOf<T extends MsgLike>(
  room: { id: string; title: string },
  messages: T[],
  now: Date,
  dismissed: ReadonlySet<string> = new Set(),
): Unanswered<T>[] {
  const newest = now.getTime() - UNANSWERED_MIN_AGE_MS;
  const oldest = now.getTime() - UNANSWERED_MAX_AGE_DAYS * 86_400_000;
  const out: Unanswered<T>[] = [];
  for (const m of messages) {
    if (!m.isMine || dismissed.has(m.id) || !looksLikeQuestion(m.text)) continue;
    const t = new Date(m.created).getTime();
    if (!(t <= newest && t >= oldest)) continue;
    if (hasReply({ id: m.id, threadId: m.parentId, sentAt: m.created }, messages)) continue;
    out.push({ message: m, roomId: room.id, roomTitle: room.title });
  }
  return out.sort((a, b) => b.message.created.localeCompare(a.message.created));
}

/** Reads stored watches. */
export function parseWatches(raw: string | null): Watch[] {
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  return data
    .filter((w): w is Watch => !!w && typeof w === "object" && ["id", "roomId", "roomTitle", "text", "sentAt", "dueAt"].every((k) => typeof (w as Record<string, unknown>)[k] === "string"))
    .map((w) => ({ id: w.id, roomId: w.roomId, threadId: typeof w.threadId === "string" ? w.threadId : null, roomTitle: w.roomTitle, text: w.text, sentAt: w.sentAt, dueAt: w.dueAt }))
    .slice(-MAX_WATCHES);
}

export function parseIdSet(raw: string | null, max = 500): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-max) : [];
  } catch { return []; }
}
