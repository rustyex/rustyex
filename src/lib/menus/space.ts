// Items of the space menu. Other tasks add items with registerSpaceItems.
import { DEVICE } from "../platform";
import { app, copyText, hideDirectRoom, markRoomRead, markRoomUnread, openDetails, openEdit, requestDeleteSpace, requestLeave, selectRoom, setPrefs, setSpaceAnnouncementOnly, setSpaceLocked } from "../state.svelte";
import type { RoomView } from "../types";
import { spaceDeepLink } from "../util";
import { audioDropIn, shareContent } from "../calls/entry";
import { call } from "../calls/service.svelte";
import { barVisible, toggleBar } from "../state/bookmarks.svelte";
import { scheduleForRoom } from "../state/meetings.svelte";
import { openSplit } from "../state/split.svelte";
import { popOutSpace } from "../state/popout.svelte";
import { exportSpace, openJumpToDate } from "../state/spaceTools.svelte";
import { archiveSpace, roomArchived, roomLow, setSpaceLow, unarchiveSpace } from "../state/spaceStates.svelte";
import { personalRoomItems } from "../personalRoom.svelte";
import type { MenuItem } from "./types";

export interface SpaceMenuCtx {
  /** Close the menu. */
  close: () => void;
  /** Run an action and close the menu. */
  act: (fn: () => void) => void;
  /** Show the folder panel. */
  showFolders: () => void;
  /** Show the notification levels. */
  showNotifications: () => void;
  /** Show the summary ranges. */
  showSummary: () => void;
  /** Show the notification sounds. */
  showSounds: () => void;
}

export type SpaceItemProvider = (room: RoomView, ctx: SpaceMenuCtx) => MenuItem[];

// Order of the groups follows Webex.
// 1 Pin, mute, read state, folder. 2 Copy. 3 People, edit, details, lock, hide. 4 Leave and delete.
const coreItems: SpaceItemProvider = (r, { act, showFolders, showNotifications, showSounds, showSummary }) => {
  const details = app.details[r.id];
  const iAmModerator = details?.isModerator ?? r.isModerator ?? false;
  const out: MenuItem[] = [
    { label: r.pinned ? "Unpin" : "Pin", icon: "pin", run: () => act(() => void setPrefs(r.id, { pinned: !r.pinned })) },
    { label: r.muted ? "Unmute" : "Mute", icon: "bell-off", run: () => act(() => void setPrefs(r.id, { muted: !r.muted })) },
    { label: "Notifications", icon: "bell", sub: true, run: showNotifications },
    { label: "Notification sound", icon: "volume", sub: true, run: showSounds },
    { label: "Mark as read", icon: "check", run: () => act(() => void markRoomRead(r.id)) },
    { label: "Mark as unread", icon: "mark-unread", run: () => act(() => void markRoomUnread(r.id)) },
    { label: roomArchived(r) ? "Unarchive" : "Archive until new activity", icon: "inbox", run: () => act(() => (roomArchived(r) ? unarchiveSpace(r.id) : archiveSpace(r.id))) },
    { label: roomLow(r.id) ? "Normal priority" : "Low priority", icon: "chevron", run: () => act(() => setSpaceLow(r.id, !roomLow(r.id))) },
    { label: "Move to folder", icon: "folder", sub: true, run: showFolders },
    { label: "Share content", icon: "screen", sep: true, run: () => act(() => void shareContent(r)) },
    { label: "Schedule a meeting", icon: "calendar", run: () => act(() => void scheduleForRoom(r)) },
    { label: "Open in split view", icon: "columns", disabled: r.id === app.selectedId, run: () => act(() => openSplit(r.id)) },
    { label: "Open in new window", icon: "external", run: () => act(() => void popOutSpace(r)) },
    ...(r.isDirect ? [] : [{ label: "Audio drop in", icon: "headphones" as const, disabled: call.status !== "idle", run: () => act(() => void audioDropIn(r)) }]),
    { label: barVisible(r.id) ? "Hide bookmarks bar" : "Show bookmarks bar", icon: "link", run: () => act(() => toggleBar(r.id)) },
    { label: "Summarize on this " + DEVICE, icon: "sparkles", sub: true, run: showSummary },
    { label: "Copy space link", icon: "link", sep: true, run: () => act(() => void copyText(spaceDeepLink(r.id))) },
    { label: "Copy space ID", icon: "copy", run: () => act(() => void copyText(r.id)) },
    { label: "Jump to date", icon: "calendar", sep: true, run: () => act(() => openJumpToDate(r.id)) },
    { label: "Export as Markdown", icon: "download", run: () => act(() => void exportSpace(r, "md")) },
    { label: "Export as JSON", icon: "download", run: () => act(() => void exportSpace(r, "json")) },
  ];
  // The meeting values come from the live details. The row stays off until they load or when the space has none.
  const link = details?.meetingLink;
  const sip = details?.sipAddress;
  out.push(
    { label: r.isDirect ? "Copy space meeting link" : "Copy meeting link", icon: "video", disabled: !link, run: () => act(() => void (link && copyText(link))) },
    { label: r.isDirect ? "Copy space SIP address" : "Copy SIP address", icon: "phone", disabled: !sip, run: () => act(() => void (sip && copyText(sip))) },
  );
  // In a chat with one person, the personal room of the other person.
  if (r.isDirect) out.push(...personalRoomItems(r.personId, r.title, act));
  if (!r.isDirect) {
    out.push(
      { label: "Add people", icon: "user-plus", sep: true, run: () => act(() => void selectRoom(r.id).then(() => { app.tab = "people"; })) },
      { label: "Edit name and description", icon: "edit", run: () => act(() => openEdit(r.id)) },
    );
  }
  out.push({ label: "Space details", icon: "info", sep: r.isDirect, run: () => act(() => openDetails(r.id)) });
  if (!r.isDirect && iAmModerator) {
    out.push({
      label: r.isLocked ? "Unlock for moderators" : "Lock for moderators",
      icon: "lock",
      run: () => act(() => void setSpaceLocked(r.id, !r.isLocked)),
    });
  }
  if (!r.isDirect && iAmModerator) {
    const on = details?.isAnnouncementOnly ?? r.isAnnouncementOnly ?? false;
    out.push({
      label: on ? "Turn off announcement mode" : "Turn on announcement mode",
      icon: "flag",
      run: () => act(() => void setSpaceAnnouncementOnly(r.id, !on)),
    });
  }
  if (r.isDirect) out.push({ label: "Hide", icon: "eye-off", run: () => act(() => void hideDirectRoom(r.id, true)) });
  if (!r.isDirect) out.push({ label: "Leave", icon: "logout", danger: true, sep: true, run: () => act(() => requestLeave(r)) });
  // Moderator and creator rights decide if Delete shows.
  if (!r.isDirect && details?.canDelete) out.push({ label: "Delete", icon: "trash", danger: true, run: () => act(() => requestDeleteSpace(r)) });
  return out;
};

const providers: { order: number; run: SpaceItemProvider }[] = [{ order: 0, run: coreItems }];

/** Adds items to the space menu. Providers with a lower order come first. */
export function registerSpaceItems(run: SpaceItemProvider, order = 50) {
  providers.push({ order, run });
  providers.sort((a, b) => a.order - b.order);
}

export function spaceMenuItems(room: RoomView, ctx: SpaceMenuCtx): MenuItem[] {
  return providers.flatMap((p) => p.run(room, ctx));
}
