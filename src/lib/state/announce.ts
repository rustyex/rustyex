// Rules for announcement mode and for deleting messages of other people.
import type { RoomView, SpaceDetails } from "../types";

/** True when the current user is a moderator. Live details win over the cached room. */
export function isModeratorOf(room: Pick<RoomView, "isModerator">, details?: Pick<SpaceDetails, "isModerator"> | null): boolean {
  return details?.isModerator ?? room.isModerator ?? false;
}

/** True when only moderators can post and the user is none. */
export function postingBlocked(room: Pick<RoomView, "isDirect" | "isAnnouncementOnly" | "isModerator">, details?: Pick<SpaceDetails, "isModerator" | "isAnnouncementOnly"> | null): boolean {
  if (room.isDirect) return false;
  const announce = details?.isAnnouncementOnly ?? room.isAnnouncementOnly ?? false;
  return announce && !isModeratorOf(room, details);
}

/** True when the Delete item shows for a message. Moderators see it for messages of other people. */
export function canDeleteMessage(isMine: boolean, room: Pick<RoomView, "isDirect" | "isModerator"> | undefined, details?: Pick<SpaceDetails, "isModerator"> | null): boolean {
  if (isMine) return true;
  if (!room || room.isDirect) return false;
  return isModeratorOf(room, details);
}
