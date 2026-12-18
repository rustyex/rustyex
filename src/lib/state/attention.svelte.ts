// VIP people, focus mode and notification sounds. The pure logic is in ../attention.ts.
// The settings hold all values. The Rust notifier reads the same settings file.
import { api } from "../api";
import type { PersonRef } from "./core.svelte";
import type { RoomView } from "../types";
import { app, notify } from "./core.svelte";
import { quietClock } from "./quiet.svelte";
import { updateSettings } from "./settings.svelte";
import { formatTime } from "../util";
import { archivedList, spaceStates, unarchivedRooms } from "./spaceStates.svelte";
import { quietCounts } from "../spaceStates";
import {
  focusActive, focusEnd, focusLine, focusRooms, isVip, spaceSound, toggledVips, withSpaceSound, soundLabel,
} from "../attention";

// ---------- VIP people ----------

export const isVipPerson = (id: string | null | undefined): boolean => isVip(app.settings, id);

/** Marks a person as VIP or removes the mark. A person without an id cannot be VIP. */
export function toggleVip(person: Pick<PersonRef, "id" | "name">) {
  if (!person.id) { notify("This person has no id, so rustyex cannot mark them."); return; }
  const was = isVip(app.settings, person.id);
  void updateSettings({ vips: toggledVips(app.settings, person.id, person.name) });
  notify(was ? person.name + " is no longer a VIP." : person.name + " is a VIP now.");
}

export function setVipThroughQuiet(on: boolean) {
  void updateSettings({ vipThroughQuiet: on });
}

// ---------- focus mode ----------

/** True while focus mode is on. Reading it follows the clock, so the end time takes effect. */
export function focusIsActive(): boolean {
  return focusActive(app.settings, quietClock.now);
}

/**
 * The rooms that count. Archived spaces are out, low priority spaces have counts of 0 and focus mode
 * applies. The dock badge, the tray count and the rail count read this list. The room filter does not change it.
 */
export function countedRooms(): RoomView[] {
  return unarchivedRooms(focusRooms(app.rooms, app.settings, quietClock.now)).map((r) => quietCounts(spaceStates.s, r));
}

/** The rooms that the list shows. */
export function listedRooms(): RoomView[] {
  // The Archived filter lists the archived spaces. Everything else leaves them out.
  if (app.chip === "archived") return archivedList();
  return countedRooms();
}

/** The banner text while focus mode is on, else null. */
export function focusBanner(): string | null {
  return focusIsActive() ? focusLine(app.settings, quietClock.now, (ms) => formatTime(new Date(ms).toISOString())) : null;
}

/** Turns focus mode on with an end time, or off. Minutes null means no end. */
export function startFocus(minutes: number | "today" | null = null) {
  const folders = app.settings.focusFolders ?? [];
  void updateSettings({ focusEnabled: true, focusUntil: focusEnd(minutes, Date.now()) });
  if (folders.length === 0 && app.settings.focusVips === false) notify("Focus mode is on, but you chose no folders and no VIPs. Pick them in Settings, Notifications.");
  else notify("Focus mode on.");
}

export function stopFocus() {
  void updateSettings({ focusEnabled: false, focusUntil: null });
  notify("Focus mode off.");
}

export function toggleFocus() {
  if (focusIsActive()) stopFocus();
  else startFocus(null);
}

/** Folders in the focus list. Toggles one folder. */
export function toggleFocusFolder(name: string) {
  const cur = app.settings.focusFolders ?? [];
  void updateSettings({ focusFolders: cur.includes(name) ? cur.filter((f) => f !== name) : [...cur, name] });
}

/** Turns focus mode off after its end time. The Rust side checks the time on its own. */
export function expireFocus() {
  if (app.settings.focusEnabled && !focusIsActive()) void updateSettings({ focusEnabled: false, focusUntil: null });
}

// ---------- notification sounds ----------

export const soundOf = (roomId: string): string => spaceSound(app.settings, roomId);
export const soundNameOf = (roomId: string): string => soundLabel(soundOf(roomId));

export function setSpaceSound(roomId: string, sound: string) {
  void updateSettings({ spaceSounds: withSpaceSound(app.settings, roomId, sound) });
}

/** Plays a sound once. A system without playback shows a note. */
export async function previewSound(sound: string) {
  if (sound === "default" || sound === "none") return;
  try { await api.previewSound(sound); } catch { notify("This sound cannot play here."); }
}
