// Types of the rooms area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.
import type { NotifyLevel } from "./prefs";

export interface RoomView {
  id: string; title: string; isDirect: boolean; teamId: string | null; teamName: string | null;
  lastActivity: string | null; unreadCount: number; pinned: boolean; muted: boolean; folder: string | null; avatar: string | null;
  /** Plain text of the newest cached top level message, at most 140 chars. */
  lastMessage: string | null;
  /** Display name of the author of lastMessage. */
  lastAuthor: string | null;
  /** Count of unread messages that mention me. */
  mentionCount: number;
  isLocked: boolean;
  /** Description of the space. */
  description: string | null;
  /** Part of unreadCount that comes from unread thread replies. */
  threadUnread: number;
  /** Id of the other person in a direct room. */
  personId: string | null;
  /** Email of the other person in a direct room. */
  personEmail: string | null;
  /** Person who created the space. */
  creatorId: string | null;
  /** I am a moderator of the space, as far as the cache knows. */
  isModerator?: boolean;
  /** My membership id in the space, when the cache knows it. */
  myMembershipId?: string | null;
  /** Which messages raise a desktop notification. */
  notify?: NotifyLevel;
  /** Announcement mode. Only moderators can post. */
  isAnnouncementOnly?: boolean;
}

export interface MemberView { membershipId: string; personId: string; displayName: string; email: string | null; avatar: string | null; isModerator: boolean; status: string | null }

/** Live details of one space. */
export interface SpaceDetails {
  id: string; title: string; description: string | null; isDirect: boolean; isLocked: boolean; created: string;
  /** Announcement mode. Only moderators can post. */
  isAnnouncementOnly: boolean;
  creatorId: string | null; creatorName: string | null; teamId: string | null; teamName: string | null;
  meetingLink: string | null; sipAddress: string | null; meetingNumber: string | null;
  /** I am a moderator of the space. */
  isModerator: boolean;
  /** I am a moderator or the creator. */
  canDelete: boolean;
}
