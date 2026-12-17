// Commands of the rooms area. The mock in ../mock/rooms.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { RoomView, MemberView, SpaceDetails, RoomPrefs } from "../types";

export const roomsApi = {
  rooms: () => invoke<RoomView[]>("rooms"),
  /** Top level messages. With withReplies the list also has thread replies. */
  setRoomPrefs: (roomId: string, prefs: RoomPrefs) => invoke<void>("set_room_prefs", { roomId, prefs }),
  // People and spaces
  members: (roomId: string) => invoke<MemberView[]>("members", { roomId }),
  /** Searches the directory by name or email. Needs at least 2 characters. */
  createSpace: (title: string, emails: string[]) => invoke<RoomView>("create_space", { title, emails }),
  renameSpace: (roomId: string, title: string) => invoke<void>("rename_space", { roomId, title }),
  /** PUT /rooms/{id} with name and description. */
  updateSpace: (roomId: string, title: string, description: string) => invoke<void>("update_space", { roomId, title, description }),
  /** DELETE /rooms/{id}. Only for moderators or the creator. */
  deleteSpace: (roomId: string) => invoke<void>("delete_space", { roomId }),
  /** Live details of a space, with meeting info and my role. */
  spaceDetails: (roomId: string) => invoke<SpaceDetails>("space_details", { roomId }),
  /** Sets the read marker before the newest message of another person. Returns false when there is none. */
  addMember: (roomId: string, email: string) => invoke<MemberView>("add_member", { roomId, email }),
  removeMember: (membershipId: string) => invoke<void>("remove_member", { membershipId }),
  leaveSpace: (roomId: string) => invoke<void>("leave_space", { roomId }),
  /** Hides or shows a direct space. Sets isRoomHidden on my membership. */
  hideDirect: (roomId: string, hidden: boolean) => invoke<void>("hide_direct", { roomId, hidden }),
  /** Gives or takes the moderator role of one membership. */
  setModerator: (membershipId: string, moderator: boolean) => invoke<MemberView>("set_moderator", { membershipId, moderator }),
  /** Locks or unlocks a space for moderators. */
  setLocked: (roomId: string, locked: boolean) => invoke<void>("set_locked", { roomId, locked }),
  /** Turns announcement mode on or off. Only moderators can do it. */
  setAnnouncementOnly: (roomId: string, on: boolean) => invoke<void>("set_announcement_only", { roomId, on }),
  /** Sends the first message to a person and returns the direct room. */
  startDirect: (email: string, markdown: string) => invoke<RoomView>("start_direct", { email, markdown }),
};

export type RoomsApi = typeof roomsApi;
