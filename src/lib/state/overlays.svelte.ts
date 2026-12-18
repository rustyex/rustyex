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
import { t as tr, tOr } from "../i18n.svelte";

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

const onOff = (on: boolean) => tr(on ? "space.act.on" : "space.act.off");

export function actions(): Action[] {
  const room = app.rooms.find((r) => r.id === app.selectedId);
  const list: Action[] = [
    { id: "msgs", title: tr("space.act.msgs"), run: () => setView("messaging") },
    { id: "threads", title: tr("space.act.threads"), run: () => setView("threads") },
    { id: "meet", title: tr("space.act.meet"), run: () => setView("meetings") },
    { id: "ment", title: tr("space.act.ment"), run: () => setView("mentions") },
    { id: "split", title: split.roomId ? tr("space.act.splitClose") : tr("space.act.splitOpen"), hint: keys("Mod+\\"), run: toggleSplit },
    { id: "personal", title: tr("space.act.personal"), run: openPersonalRoom },
    { id: "create", title: tr("space.act.create"), run: () => openDialog("createSpace") },
    { id: "direct", title: tr("space.act.direct"), run: () => openDialog("direct") },
    { id: "settings", title: tr("space.act.settings"), run: () => openDialog("settings") },
    { id: "theme", title: tr("space.act.theme"), hint: tr("space.act.themeNow", { theme: tOr("space.act.theme." + app.settings.theme, app.settings.theme) }), run: toggleTheme },
    { id: "density", title: tr("space.act.density"), hint: onOff(app.settings.density === "compact"), run: toggleDensity },
    { id: "replies", title: tr("space.act.replies"), hint: onOff(!!app.settings.showThreadReplies), run: () => void updateSettings({ showThreadReplies: !app.settings.showThreadReplies }) },
    { id: "enter", title: tr("space.act.enter"), hint: onOff(!!app.settings.sendOnEnter), run: toggleSendOnEnter },
    { id: "quiet", title: tr("space.act.quiet"), hint: onOff(!!quietEnabled()), run: toggleQuietHours },
    { id: "focus", title: tr("space.act.focus"), hint: onOff(!!focusIsActive()), run: toggleFocus },
    ...(focusIsActive() ? [] : [{ id: "focus-1h", title: tr("space.act.focus1h"), run: () => startFocus(60) }]),
    ...(focusIsActive() ? [{ id: "focus-off", title: tr("space.act.focusOff"), run: stopFocus }] : []),
    { id: "search", title: tr("space.act.search"), hint: keys("Mod+Shift+F"), run: openSearch },
    { id: "logout", title: tr("space.act.logout"), run: () => void logout() },
  ];
  if (room) {
    list.push(
      { id: "pin", title: room.pinned ? tr("space.act.unpinRoom") : tr("space.act.pinRoom"), run: () => void setPrefs(room.id, { pinned: !room.pinned }) },
      { id: "mute", title: room.muted ? tr("space.act.unmuteRoom") : tr("space.act.muteRoom"), run: () => void setPrefs(room.id, { muted: !room.muted }) },
      { id: "details", title: tr("space.act.details"), run: () => openDetails(room.id) },
      { id: "popout", title: tr("space.act.popout"), run: () => void popOutSpace(room) },
    );
  }
  return list;
}

