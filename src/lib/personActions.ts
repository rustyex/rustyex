// Actions on a person. The person menu, the profile card, search results and the palette share them.
import { api } from "./api";
import type { MemberView, MessageView, PersonView, RoomView } from "./types";
import { app, copyText, notify, openDialog, openDraftDirect, requestRemoveMember, selectRoom, type PersonRef } from "./state.svelte";
import { callEmail, callPerson } from "./calls/entry";
import { errText } from "./util";
import { profileAnchor } from "./profileAnchor.svelte";
import { t } from "./i18n.svelte";

export const refFromMember = (m: MemberView, roomId: string): PersonRef => ({ id: m.personId, name: m.displayName, email: m.email, avatar: m.avatar, roomId });
export const refFromMessage = (m: MessageView): PersonRef => ({ id: m.authorId, name: m.authorName, email: null, avatar: m.authorAvatar, roomId: m.roomId });
export const refFromRoom = (r: RoomView): PersonRef => ({ id: r.personId, name: r.title, email: r.personEmail, avatar: r.avatar });
export const refFromPerson = (p: PersonView): PersonRef => ({ id: p.id, name: p.displayName, email: p.email, avatar: p.avatar });

export const isMe = (ref: PersonRef) => !!ref.id && ref.id === app.me?.id;

/** The direct room with this person, when the room list has one. */
export function findDirectRoom(ref: PersonRef): RoomView | undefined {
  return app.rooms.find(
    (r) => r.isDirect && ((!!ref.id && r.personId === ref.id) || (!!ref.email && r.personEmail?.toLowerCase() === ref.email.toLowerCase())),
  );
}

/** The email of a person. Reads the profile when the reference has none. */
export async function resolveEmail(ref: PersonRef): Promise<string | null> {
  if (ref.email) return ref.email;
  if (!ref.id) return null;
  try { return (await api.personProfile(ref.id)).emails[0] ?? null; } catch { return null; }
}

/** Opens the menu below the button that was clicked. roomId is the direct room row that holds the button. */
export function openPersonMenu(e: MouseEvent, person: PersonRef, roomId: string | null = null) {
  e.stopPropagation();
  e.preventDefault();
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  app.paletteOpen = false;
  app.menu = null;
  app.personMenu = { person, x: r.right, y: r.bottom + 4, roomId };
}

/** Opens the profile card. The anchor is the corner next to the clicked element. */
export function showProfile(person: PersonRef, anchor?: { x: number; y: number }) {
  app.personMenu = null;
  app.profile = person;
  profileAnchor.ref = anchor ? app.profile : null;
  if (anchor) { profileAnchor.x = anchor.x; profileAnchor.y = anchor.y; }
}

/** Opens the direct room, or an empty chat with the person when no direct room exists yet. */
export async function messagePerson(ref: PersonRef) {
  app.personMenu = null;
  app.profile = null;
  app.searchOpen = false;
  app.paletteOpen = false;
  const room = findDirectRoom(ref);
  if (room) { await selectRoom(room.id); return; }
  const email = await resolveEmail(ref);
  if (!email) { notify(t("err.noEmail", { name: ref.name })); return; }
  openDraftDirect({ email, name: ref.name, id: ref.id ?? null, avatar: ref.avatar ?? null });
}

export async function callPersonRef(ref: PersonRef, video: boolean) {
  app.personMenu = null;
  app.profile = null;
  app.searchOpen = false;
  app.paletteOpen = false;
  const room = findDirectRoom(ref);
  if (room) { await callPerson(room, video); return; }
  const email = await resolveEmail(ref);
  if (!email) { notify(t("err.noEmail", { name: ref.name })); return; }
  await callEmail(email, ref.name, video);
}

export async function copyEmail(ref: PersonRef) {
  app.personMenu = null;
  const email = await resolveEmail(ref);
  if (!email) { notify(t("err.noEmail", { name: ref.name })); return; }
  await copyText(email);
}

export function openAddToSpace(ref: PersonRef) {
  app.personMenu = null;
  app.profile = null;
  app.addToSpace = ref;
}

/** True when I am a moderator of the space and the person is another member of it. */
export function canRemove(ref: PersonRef): boolean {
  const roomId = ref.roomId;
  if (!roomId || !ref.id || isMe(ref)) return false;
  const room = app.rooms.find((r) => r.id === roomId);
  if (!room || room.isDirect) return false;
  const list = app.members[roomId] ?? [];
  return list.some((m) => m.personId === app.me?.id && m.isModerator) && list.some((m) => m.personId === ref.id);
}

export function removeFromSpace(ref: PersonRef) {
  app.personMenu = null;
  const roomId = ref.roomId;
  const member = roomId ? (app.members[roomId] ?? []).find((m) => m.personId === ref.id) : undefined;
  if (!roomId || !member) { notify(t("err.notInSpace", { name: ref.name })); return; }
  requestRemoveMember(roomId, member);
}

/** Adds the person to a space by email. */
export async function addPersonToSpace(ref: PersonRef, roomId: string): Promise<boolean> {
  const email = await resolveEmail(ref);
  if (!email) { notify(t("err.noEmail", { name: ref.name })); return false; }
  try {
    await api.addMember(roomId, email);
    delete app.members[roomId];
    return true;
  } catch (e) {
    notify(t("err.addNamed", { name: ref.name, error: errText(e) }));
    return false;
  }
}
