// Pure helpers of the message timeline. MessageList renders the rows that buildRows returns.
import type { MessageView } from "./types";

const dayKey = (iso: string) => new Date(iso).toDateString();

export type Row =
  | { kind: "day"; key: string; label: string }
  | { kind: "new"; key: string }
  | { kind: "msg"; key: string; msg: MessageView; first: boolean };

/**
 * Returns the id of the first unread message.
 * The count is the number of unread messages from other people. My own messages never count.
 * If the count is larger than the loaded list, the oldest loaded message from another person is returned.
 * Returns null when nothing is unread.
 */
export function firstUnreadId(messages: MessageView[], unread: number): string | null {
  if (unread <= 0) return null;
  let left = unread;
  let found: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.isMine) continue;
    found = m.id;
    if (--left === 0) break;
  }
  return found;
}

/**
 * Builds the rows of the timeline.
 * groupMs is the pause that starts a new group. Infinity means only another author starts one.
 * dayLabel formats the text of a day divider.
 * The "new" row sits above the message with the id unreadId, after the day divider.
 */
export function buildRows(
  messages: MessageView[],
  groupMs: number,
  dayLabel: (iso: string) => string,
  unreadId: string | null = null,
): Row[] {
  const out: Row[] = [];
  let prev: MessageView | null = null;
  for (const m of messages) {
    const newDay = !prev || dayKey(prev.created) !== dayKey(m.created);
    if (newDay) out.push({ kind: "day", key: "d-" + m.id, label: dayLabel(m.created) });
    if (m.id === unreadId) out.push({ kind: "new", key: "new-line" });
    // Another author or a reply in another thread starts a new group. A day divider does not.
    // Within one day, a pause longer than the group setting starts a new group.
    const first =
      !prev ||
      prev.authorId !== m.authorId ||
      (prev.parentId ?? null) !== (m.parentId ?? null) ||
      (!newDay && new Date(m.created).getTime() - new Date(prev.created).getTime() > groupMs);
    out.push({ kind: "msg", key: m.id, msg: m, first: first || m.id === unreadId });
    prev = m;
  }
  return out;
}
