// Items of the person menu. Other tasks add items with registerPersonItems.
import { app, copyText, hideDirectRoom, markRoomRead, markRoomUnread, setMemberModerator, setPrefs } from "../state.svelte";
import { callPersonRef, canRemove, copyEmail, isMe, messagePerson, openAddToSpace, removeFromSpace, showProfile } from "../personActions";
import type { PersonRef } from "../state.svelte";
import type { MemberView, RoomView } from "../types";
import { personalRoomItems } from "../personalRoom.svelte";
import { isVipPerson, toggleVip } from "../state/attention.svelte";
import type { MenuItem } from "./types";

/** The member row of the person, when I am a moderator of the group space that shows them. */
function moderatorTarget(p: PersonRef): { roomId: string; member: MemberView } | null {
  const roomId = p.roomId;
  if (!roomId || !p.id || isMe(p)) return null;
  const space = app.rooms.find((r) => r.id === roomId);
  if (!space || space.isDirect) return null;
  const list = app.members[roomId] ?? [];
  if (!list.some((m) => m.personId === app.me?.id && m.isModerator)) return null;
  const member = list.find((m) => m.personId === p.id);
  return member ? { roomId, member } : null;
}

export type PersonItemProvider = (person: PersonRef, room: RoomView | undefined) => MenuItem[];

const coreItems: PersonItemProvider = (p, room) => {
  const out: MenuItem[] = [{ label: "View profile", icon: "user", run: () => showProfile(p) }];
  if (!isMe(p)) {
    out.push(
      { label: "Message", icon: "chat", run: () => void messagePerson(p) },
      { label: "Audio call", icon: "phone", run: () => void callPersonRef(p, false) },
      { label: "Video call", icon: "video", run: () => void callPersonRef(p, true) },
    );
  }
  if (!isMe(p)) out.push({ label: isVipPerson(p.id) ? "Remove VIP" : "Mark as VIP", icon: "star", disabled: !p.id, run: () => { app.personMenu = null; toggleVip(p); } });
  if (!isMe(p)) out.push(...personalRoomItems(p.id, p.name, (fn) => { app.personMenu = null; fn(); }));
  out.push({ label: "Copy email", icon: "copy", run: () => void copyEmail(p) });
  const id = p.id;
  out.push({ label: "Copy person ID", icon: "copy", disabled: !id, run: () => { app.personMenu = null; if (id) void copyText(id); } });
  if (!isMe(p)) out.push({ label: "Add to space", icon: "user-plus", run: () => openAddToSpace(p) });
  // A moderator of the space sees the role action. The shown row is the opposite of the current role.
  const target = moderatorTarget(p);
  if (target) {
    const { roomId, member } = target;
    out.push({
      label: member.isModerator ? "Remove moderator" : "Make moderator",
      icon: "user",
      sep: true,
      run: () => { app.personMenu = null; void setMemberModerator(roomId, member.membershipId, !member.isModerator); },
    });
  }
  if (canRemove(p)) out.push({ label: "Remove from space", icon: "close", danger: true, sep: !target, run: () => removeFromSpace(p) });
  if (room) {
    const r = room;
    if (r.isDirect) out.push({ label: "Hide", icon: "eye-off", sep: true, run: () => { app.personMenu = null; void hideDirectRoom(r.id, true); } });
    out.push(
      { label: r.pinned ? "Unpin" : "Pin", icon: "pin", sep: !r.isDirect, run: () => { app.personMenu = null; void setPrefs(r.id, { pinned: !r.pinned }); } },
      { label: r.muted ? "Unmute" : "Mute", icon: "bell-off", run: () => { app.personMenu = null; void setPrefs(r.id, { muted: !r.muted }); } },
      { label: "Mark as read", icon: "check", run: () => { app.personMenu = null; void markRoomRead(r.id); } },
      { label: "Mark as unread", icon: "mark-unread", run: () => { app.personMenu = null; void markRoomUnread(r.id); } },
    );
  }
  return out;
};

const providers: { order: number; run: PersonItemProvider }[] = [{ order: 0, run: coreItems }];

/** Adds items to the person menu. Providers with a lower order come first. */
export function registerPersonItems(run: PersonItemProvider, order = 50) {
  providers.push({ order, run });
  providers.sort((a, b) => a.order - b.order);
}

export function personMenuItems(person: PersonRef, room: RoomView | undefined): MenuItem[] {
  return providers.flatMap((p) => p.run(person, room));
}
