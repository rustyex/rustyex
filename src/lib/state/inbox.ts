// Pure logic of the unified unread inbox. The state is in inbox.svelte.ts.
import type { MessageView, RoomView } from "../types";
import { displayTitle } from "./spaceTitle";

/** One unread message with the space it belongs to. */
export interface InboxItem {
  message: MessageView;
  roomId: string;
  roomTitle: string;
  isDirect: boolean;
  mentionsMe: boolean;
}

/** At most this many messages per space. */
export const PER_ROOM = 30;

/** Unread top level messages of a room. Thread replies count in unreadCount but not in the timeline. */
export function unreadTopLevel(room: Pick<RoomView, "unreadCount" | "threadUnread">): number {
  return Math.max(0, room.unreadCount - room.threadUnread);
}

/** The unread messages of one room. They are the newest messages of other people, as many as the room has unread. */
export function unreadOf(room: RoomView, messages: MessageView[]): InboxItem[] {
  const n = Math.min(unreadTopLevel(room), PER_ROOM);
  if (n === 0) return [];
  const others = messages.filter((m) => !m.parentId && !m.isMine);
  return others.slice(-n).map((message) => ({ message, roomId: room.id, roomTitle: displayTitle(room), isDirect: room.isDirect, mentionsMe: message.mentionsMe }));
}

/** Newest first. */
export function sortInbox(items: InboxItem[]): InboxItem[] {
  return [...items].sort((a, b) => b.message.created.localeCompare(a.message.created));
}

/** Spaces that the inbox loads. Muted spaces stay out, like in the badge of the rail. */
export function inboxRooms(rooms: RoomView[]): RoomView[] {
  return rooms.filter((r) => !r.muted && unreadTopLevel(r) > 0);
}

/** A key that changes when the unread state of the inbox changes. */
export function inboxKey(rooms: RoomView[]): string {
  return inboxRooms(rooms).map((r) => r.id + ":" + unreadTopLevel(r)).sort().join(",");
}
