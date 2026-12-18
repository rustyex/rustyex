import { app } from "./core.svelte";
import type { DialogName } from "./core.svelte";
import { logout } from "./session.svelte";
import { setView } from "./views.svelte";
import { closeThread } from "./threads.svelte";
import { setPrefs, openDetails, openPersonalRoom } from "./spaces.svelte";
import { split, toggleSplit } from "./split.svelte";
import { updateSettings, toggleTheme, toggleDensity, toggleSendOnEnter } from "./settings.svelte";
import { toggleQuietHours, quietEnabled } from "./quiet.svelte";
import { focusIsActive, startFocus, stopFocus, toggleFocus } from "./attention.svelte";
import { keys } from "../platform";
import { popOutSpace } from "./popout.svelte";

// ---------- overlays ----------

export function openPalette() { app.searchOpen = false; app.menu = null; app.personMenu = null; app.paletteOpen = true; }
export function openSearch() { app.paletteOpen = false; app.menu = null; app.personMenu = null; app.searchOpen = true; }
export function openDialog(d: DialogName) { app.paletteOpen = false; app.searchOpen = false; app.menu = null; app.dialog = d; }

/** Close the top most overlay. Returns true when something closed. */
export function escape(): boolean {
  if (app.viewer) { app.viewer = null; return true; }
  if (app.confirm) { app.confirm = null; return true; }
  if (app.addToSpace) { app.addToSpace = null; return true; }
  if (app.profile) { app.profile = null; return true; }
  if (app.detailsRoomId) { app.detailsRoomId = null; return true; }
  if (app.personalOpen) { app.personalOpen = false; return true; }
  if (app.personMenu) { app.personMenu = null; return true; }
  if (app.dialog) { app.dialog = null; return true; }
  if (app.menu) { app.menu = null; return true; }
  if (app.paletteOpen) { app.paletteOpen = false; return true; }
  if (app.searchOpen) { app.searchOpen = false; return true; }
  if (app.thread) { closeThread(); return true; }
  return false;
}

export interface Action { id: string; title: string; hint?: string; run: () => void }

export function actions(): Action[] {
  const room = app.rooms.find((r) => r.id === app.selectedId);
  const list: Action[] = [
    { id: "msgs", title: "Go to Messaging", run: () => setView("messaging") },
    { id: "threads", title: "Go to Threads", run: () => setView("threads") },
    { id: "meet", title: "Go to Meetings", run: () => setView("meetings") },
    { id: "ment", title: "Go to Mentions", run: () => setView("mentions") },
    { id: "split", title: split.roomId ? "Close split view" : "Open split view", hint: keys("Mod+\\"), run: toggleSplit },
    { id: "personal", title: "My personal room", run: openPersonalRoom },
    { id: "create", title: "Create a space", run: () => openDialog("createSpace") },
    { id: "direct", title: "Message a person", run: () => openDialog("direct") },
    { id: "settings", title: "Open settings", run: () => openDialog("settings") },
    { id: "theme", title: "Toggle theme", hint: "Now " + app.settings.theme, run: toggleTheme },
    { id: "density", title: "Toggle compact mode", hint: app.settings.density === "compact" ? "On" : "Off", run: toggleDensity },
    { id: "replies", title: "Toggle thread replies in timeline", hint: app.settings.showThreadReplies ? "On" : "Off", run: () => void updateSettings({ showThreadReplies: !app.settings.showThreadReplies }) },
    { id: "enter", title: "Toggle send on Enter", hint: app.settings.sendOnEnter ? "On" : "Off", run: toggleSendOnEnter },
    { id: "quiet", title: "Toggle quiet hours", hint: quietEnabled() ? "On" : "Off", run: toggleQuietHours },
    { id: "focus", title: "Toggle focus mode", hint: focusIsActive() ? "On" : "Off", run: toggleFocus },
    ...(focusIsActive() ? [] : [{ id: "focus-1h", title: "Start focus mode for 1 hour", run: () => startFocus(60) }]),
    ...(focusIsActive() ? [{ id: "focus-off", title: "Stop focus mode", run: stopFocus }] : []),
    { id: "search", title: "Search messages", hint: keys("Mod+Shift+F"), run: openSearch },
    { id: "logout", title: "Log out", run: () => void logout() },
  ];
  if (room) {
    list.push(
      { id: "pin", title: room.pinned ? "Unpin this room" : "Pin this room", run: () => void setPrefs(room.id, { pinned: !room.pinned }) },
      { id: "mute", title: room.muted ? "Unmute this room" : "Mute this room", run: () => void setPrefs(room.id, { muted: !room.muted }) },
      { id: "details", title: "Space details", run: () => openDetails(room.id) },
      { id: "popout", title: "Open this space in a new window", run: () => void popOutSpace(room) },
    );
  }
  return list;
}

