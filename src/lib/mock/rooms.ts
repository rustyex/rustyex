// Mock of the rooms commands for demo mode. Same shape as ../api/rooms.ts.
import type { RoomView, MemberView, SpaceDetails, RoomPrefs } from "../types";
import type { RoomsApi } from "../api/rooms";
import { ids, ME, PEOPLE, DIRECTORY, presence, ME_STATUS, NOW, rooms, store, roomThreadUnread, members, membersOf, delay, clone, mockMessage, pushMessage } from "./core";

/** Direct spaces that the user hid. A new message shows them again. */
const hidden = new Set<string>();
/** Spaces in announcement mode. */
const announcementOnly = new Set<string>(["r-5", "r-13"]);

export const roomsMock: RoomsApi = {
  rooms: () =>
    delay(clone(rooms.filter((r) => !hidden.has(r.id)).map((r) => {
      const tu = roomThreadUnread(r.id);
      return { ...r, unreadCount: r.unreadCount + tu, threadUnread: tu, isAnnouncementOnly: announcementOnly.has(r.id), isModerator: !!membersOf(r).find((m) => m.personId === ME.id)?.isModerator };
    }))),
  setRoomPrefs: async (roomId: string, prefs: RoomPrefs) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) Object.assign(room, prefs);
  },
  members: async (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    return delay(room ? clone(membersOf(room)) : [], 150);
  },
  updateSpace: async (roomId, title, description) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) { room.title = title; room.description = description || null; }
    return delay(undefined, 150);
  },
  deleteSpace: async (roomId) => {
    const i = rooms.findIndex((r) => r.id === roomId);
    if (i >= 0) rooms.splice(i, 1);
    return delay(undefined, 150);
  },
  spaceDetails: async (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) throw "Space not found.";
    const mine = membersOf(room).find((m) => m.personId === ME.id);
    const creator = room.creatorId === ME.id ? ME.displayName : DIRECTORY.find((p) => p.id === room.creatorId)?.displayName ?? null;
    const slug = room.title.toLowerCase().replace(/[^a-z]+/g, "-");
    const d: SpaceDetails = {
      id: room.id, title: room.title, description: room.description, isDirect: room.isDirect, isLocked: room.isLocked, isAnnouncementOnly: announcementOnly.has(room.id),
      created: new Date(NOW - 190 * 86_400_000).toISOString(), creatorId: room.creatorId, creatorName: creator,
      teamId: room.teamId, teamName: room.teamName,
      meetingLink: "https://example.webex.com/meet/" + slug, sipAddress: slug + "@example.webex.com", meetingNumber: "2551 " + (100 + room.title.length * 13) + " 000",
      isModerator: !!mine?.isModerator, canDelete: !room.isDirect && (!!mine?.isModerator || room.creatorId === ME.id),
    };
    return delay(clone(d), 200);
  },
  createSpace: async (title, emails) => {
    const room: RoomView = {
      id: "r-new-" + ids.n++, title, isDirect: false, teamId: null, teamName: null, lastActivity: new Date().toISOString(), unreadCount: 0,
      pinned: false, muted: false, folder: null, avatar: null, lastMessage: null, lastAuthor: null, mentionCount: 0, isLocked: false, description: null, threadUnread: 0, personId: null, personEmail: null, creatorId: ME.id,
    };
    rooms.push(room);
    store.set(room.id, []);
    members.set(room.id, [
      { membershipId: "mb-" + room.id + "-me", personId: ME.id, displayName: ME.displayName, email: ME.email, avatar: null, isModerator: true, status: ME_STATUS },
      ...emails.map((e, i) => {
        const p = PEOPLE.find((x) => x.email === e);
        return { membershipId: "mb-" + room.id + "-" + i, personId: p?.id ?? "u-x-" + i, displayName: p?.displayName ?? e, email: e, avatar: null, isModerator: false, status: p ? presence.get(p.id) ?? null : null };
      }),
    ]);
    return delay(clone(room), 250);
  },
  renameSpace: async (roomId, title) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) room.title = title;
  },
  addMember: async (roomId, email) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) throw "Room not found.";
    const p = PEOPLE.find((x) => x.email === email);
    const m: MemberView = { membershipId: "mb-" + roomId + "-" + ids.n++, personId: p?.id ?? "u-x-" + ids.n, displayName: p?.displayName ?? email, email, avatar: null, isModerator: false, status: p ? presence.get(p.id) ?? null : null };
    membersOf(room).push(m);
    return delay(clone(m), 200);
  },
  removeMember: async (membershipId) => {
    for (const [id, list] of members) members.set(id, list.filter((m) => m.membershipId !== membershipId));
  },
  leaveSpace: async (roomId) => {
    const i = rooms.findIndex((r) => r.id === roomId);
    if (i >= 0) rooms.splice(i, 1);
  },
  hideDirect: async (roomId, hide) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room?.isDirect) return;
    if (hide) hidden.add(roomId); else hidden.delete(roomId);
    return delay(undefined, 100);
  },
  setModerator: async (membershipId, moderator) => {
    for (const list of members.values()) {
      const m = list.find((x) => x.membershipId === membershipId);
      if (m) {
        m.isModerator = moderator;
        return delay(clone(m), 150);
      }
    }
    throw "Membership not found.";
  },
  setLocked: async (roomId, locked) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) room.isLocked = locked;
    return delay(undefined, 150);
  },
  setAnnouncementOnly: async (roomId, on) => {
    if (on) announcementOnly.add(roomId); else announcementOnly.delete(roomId);
    return delay(undefined, 150);
  },
  startDirect: async (email, markdown) => {
    const p = DIRECTORY.find((x) => x.email === email);
    let room = rooms.find((r) => r.isDirect && (r.title === p?.displayName || r.personEmail === email));
    if (!room) {
      room = {
        id: "r-new-" + ids.n++, title: p?.displayName ?? email, isDirect: true, teamId: null, teamName: null, lastActivity: new Date().toISOString(), unreadCount: 0,
        pinned: false, muted: false, folder: null, avatar: null, lastMessage: null, lastAuthor: null, mentionCount: 0, isLocked: false, description: null, threadUnread: 0, personId: p?.id ?? null, personEmail: email, creatorId: ME.id,
      };
      rooms.push(room);
      store.set(room.id, []);
    }
    hidden.delete(room.id);
    pushMessage(mockMessage(room.id, null, markdown, []));
    return delay(clone(room), 250);
  },
};
