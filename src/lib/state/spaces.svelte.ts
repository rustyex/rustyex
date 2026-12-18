import { api } from "../api";
import type { MemberView, RoomPrefs, RoomView, SpaceDetails } from "../types";
import { errText } from "../util";
import { app, notify, askConfirm } from "./core.svelte";
import { visibleRooms } from "./sections.svelte";
import { setPresence } from "./presence.svelte";
import { refreshRooms, selectRoom } from "./rooms.svelte";
import { closeThread } from "./threads.svelte";
import { openDialog } from "./overlays.svelte";
import { t } from "../i18n.svelte";

export async function loadMembers(roomId: string, force = false): Promise<MemberView[]> {
  if (!force && app.members[roomId]) return app.members[roomId];
  try {
    const list = await api.members(roomId);
    app.members[roomId] = list;
    setPresence(list.filter((m) => m.status).map((m) => ({ id: m.personId, status: m.status })));
    return list;
  } catch (e) {
    notify(t("err.loadMembers", { error: errText(e) }));
    return app.members[roomId] ?? [];
  }
}

export async function setPrefs(roomId: string, patch: Partial<RoomPrefs>) {
  const room = app.rooms.find((r) => r.id === roomId);
  if (!room) return;
  const before: RoomPrefs = { pinned: room.pinned, muted: room.muted, folder: room.folder };
  const next: RoomPrefs = { ...before, ...patch };
  Object.assign(room, next);
  try {
    await api.setRoomPrefs(roomId, next);
  } catch (e) {
    Object.assign(room, before);
    notify(errText(e));
  }
}

export async function markRoomRead(roomId: string) {
  const room = app.rooms.find((r) => r.id === roomId);
  if (room) { room.unreadCount = room.threadUnread; room.mentionCount = 0; }
  try { await api.markRead(roomId); await refreshRooms(); } catch (e) { notify(errText(e)); }
}

export async function markRoomUnread(roomId: string) {
  try {
    if (!(await api.markUnread(roomId))) { notify(t("err.noMarkUnread")); return; }
    await refreshRooms();
  } catch (e) { notify(errText(e)); }
}

/** Loads live details of a space and keeps them in app.details. */
export async function loadDetails(roomId: string, force = false): Promise<SpaceDetails | null> {
  if (!force && app.details[roomId]) return app.details[roomId];
  try {
    const d = await api.spaceDetails(roomId);
    app.details[roomId] = d;
    return d;
  } catch (e) {
    notify(t("err.loadDetails", { error: errText(e) }));
    return null;
  }
}

export function openEdit(roomId: string) {
  app.editRoomId = roomId;
  openDialog("rename");
}

export function openDetails(roomId: string) {
  app.paletteOpen = false; app.searchOpen = false; app.menu = null;
  app.detailsRoomId = roomId;
  void loadDetails(roomId, true);
}

export async function saveSpace(roomId: string, title: string, description: string): Promise<boolean> {
  try {
    await api.updateSpace(roomId, title, description);
    const room = app.rooms.find((r) => r.id === roomId);
    if (room) { room.title = title; room.description = description || null; }
    if (app.details[roomId]) app.details[roomId] = { ...app.details[roomId], title, description: description || null };
    return true;
  } catch (e) {
    notify(t("err.saveSpace", { error: errText(e) }));
    return false;
  }
}

export function requestDeleteSpace(room: RoomView) {
  askConfirm({
    title: t("confirm.deleteSpace.title"),
    body: t("confirm.deleteSpace.body", { title: room.title }),
    label: t("common.delete"),
    danger: true,
    run: async () => {
      try {
        await api.deleteSpace(room.id);
        dropRoom(room.id);
      } catch (e) {
        notify(t("err.deleteSpace", { error: errText(e) }));
      }
    },
  });
}

async function dropRoom(roomId: string) {
  app.rooms = app.rooms.filter((r) => r.id !== roomId);
  delete app.details[roomId];
  if (app.detailsRoomId === roomId) app.detailsRoomId = null;
  if (app.selectedId === roomId) {
    app.selectedId = null;
    closeThread();
    const next = visibleRooms()[0];
    if (next) await selectRoom(next.id);
  }
}

/** Loads my personal meeting room once. A 403 or 404 answer gives the state "unavailable". */
export async function loadPersonalRoom(force = false) {
  if (!force && (app.personal.status === "ready" || app.personal.status === "loading" || app.personal.status === "unavailable")) return;
  app.personal = { status: "loading", data: null, error: "" };
  try {
    const data = await api.personalRoom();
    app.personal = data ? { status: "ready", data, error: "" } : { status: "unavailable", data: null, error: "" };
  } catch (e) {
    app.personal = { status: "error", data: null, error: errText(e) };
  }
}

export function openPersonalRoom() {
  app.paletteOpen = false; app.searchOpen = false; app.menu = null;
  app.personalOpen = true;
  void loadPersonalRoom();
}

// ---------- spaces and people ----------

export async function createSpace(title: string, emails: string[]): Promise<boolean> {
  try {
    const room = await api.createSpace(title, emails);
    await refreshRooms();
    await selectRoom(room.id);
    return true;
  } catch (e) {
    notify(t("err.createSpace", { error: errText(e) }));
    return false;
  }
}

/** Shows an empty chat with a person who has no direct room yet. The first message creates the room. */
export function openDraftDirect(p: { email: string; name: string; id?: string | null; avatar?: string | null }) {
  const known = app.rooms.find((r) => r.isDirect && r.personEmail?.toLowerCase() === p.email.toLowerCase());
  if (known) { void selectRoom(known.id); return; }
  app.paletteOpen = false; app.searchOpen = false; app.menu = null; app.dialog = null;
  app.personMenu = null; app.profile = null;
  app.view = "messaging";
  app.selectedId = null;
  closeThread();
  app.draftDirect = { email: p.email, name: p.name || p.email, id: p.id ?? null, avatar: p.avatar ?? null };
}

export async function startDirect(email: string, text: string): Promise<boolean> {
  try {
    const room = await api.startDirect(email, text);
    await refreshRooms();
    await selectRoom(room.id);
    return true;
  } catch (e) {
    notify(t("err.startConversation", { error: errText(e) }));
    return false;
  }
}

export async function renameSpace(roomId: string, title: string): Promise<boolean> {
  try {
    await api.renameSpace(roomId, title);
    const room = app.rooms.find((r) => r.id === roomId);
    if (room) room.title = title;
    return true;
  } catch (e) {
    notify(t("err.rename", { error: errText(e) }));
    return false;
  }
}

export function requestLeave(room: RoomView) {
  askConfirm({
    title: t("confirm.leave.title"),
    body: t("confirm.leave.body", { title: room.title }),
    label: t("common.leave"),
    danger: true,
    run: async () => {
      try {
        await api.leaveSpace(room.id);
        app.rooms = app.rooms.filter((r) => r.id !== room.id);
        if (app.selectedId === room.id) {
          app.selectedId = null;
          closeThread();
          const next = visibleRooms()[0];
          if (next) await selectRoom(next.id);
        }
      } catch (e) {
        notify(t("err.leave", { error: errText(e) }));
      }
    },
  });
}

export async function addPerson(roomId: string, email: string): Promise<boolean> {
  try {
    await api.addMember(roomId, email);
    await loadMembers(roomId, true);
    return true;
  } catch (e) {
    notify(t("err.addPerson", { error: errText(e) }));
    return false;
  }
}

export function requestRemoveMember(roomId: string, member: MemberView) {
  askConfirm({
    title: t("confirm.remove.title"),
    body: t("confirm.remove.body", { name: member.displayName }),
    label: t("common.remove"),
    danger: true,
    run: async () => {
      try {
        await api.removeMember(member.membershipId);
        app.members[roomId] = (app.members[roomId] ?? []).filter((m) => m.membershipId !== member.membershipId);
      } catch (e) {
        notify(t("err.removePerson", { error: errText(e) }));
      }
    },
  });
}
