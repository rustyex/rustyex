// VIP people, focus mode and notification sounds. The logic is pure, so unit tests can call it without a DOM.
// The Rust twin is crates/rustyex-core/src/attention.rs. Change both together.
import type { RoomView } from "./types";
import { t } from "./i18n.svelte";

/** The settings fields that this file reads. */
export interface AttentionSettings {
  vips?: Record<string, string>;
  vipThroughQuiet?: boolean;
  focusEnabled?: boolean;
  focusFolders?: string[];
  focusVips?: boolean;
  focusUntil?: number | null;
  spaceSounds?: Record<string, string>;
}

type RoomLike = Pick<RoomView, "folder" | "isDirect" | "personId">;

// ---------- VIP people ----------

export const vipMap = (s: AttentionSettings): Record<string, string> => s.vips ?? {};

export function isVip(s: AttentionSettings, personId: string | null | undefined): boolean {
  return !!personId && Object.prototype.hasOwnProperty.call(vipMap(s), personId);
}

/** VIP people as a list, sorted by name. */
export function vipList(s: AttentionSettings): { id: string; name: string }[] {
  return Object.entries(vipMap(s))
    .map(([id, name]) => ({ id, name: name || id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Returns the VIP map with the person added or removed. The input stays as it is. */
export function toggledVips(s: AttentionSettings, id: string, name: string): Record<string, string> {
  const next = { ...vipMap(s) };
  if (isVip(s, id)) delete next[id];
  else next[id] = name;
  return next;
}

/** True when the room is a direct room with a VIP person. */
export function isVipRoom(s: AttentionSettings, r: Pick<RoomView, "isDirect" | "personId">): boolean {
  return r.isDirect && isVip(s, r.personId);
}

// ---------- focus mode ----------

/** True while focus mode is on and its end time has not passed. */
export function focusActive(s: AttentionSettings, now: number): boolean {
  if (!s.focusEnabled) return false;
  return s.focusUntil == null || now < s.focusUntil;
}

/** True when a space stays in the list during focus mode.
 *  A space stays in a chosen folder, or as a direct space with a VIP person. */
export function roomInFocus(s: AttentionSettings, r: RoomLike): boolean {
  if (r.folder && (s.focusFolders ?? []).includes(r.folder)) return true;
  return s.focusVips !== false && r.isDirect && isVip(s, r.personId);
}

/** The rooms that the list, the badge and the tray count show. All rooms when focus mode is off. */
export function focusRooms<T extends RoomLike>(rooms: T[], s: AttentionSettings, now: number): T[] {
  return focusActive(s, now) ? rooms.filter((r) => roomInFocus(s, r)) : rooms;
}

/** End times that the focus menu offers. */
export const FOCUS_DURATIONS: { label: string; minutes: number | "today" | null }[] = [
  { label: "30 minutes", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "2 hours", minutes: 120 },
  { label: "Until the end of today", minutes: "today" },
  { label: "Until I turn it off", minutes: null },
];

/** The end time in ms for a choice, or null for no end. */
export function focusEnd(minutes: number | "today" | null, now: number): number | null {
  if (minutes === null) return null;
  if (minutes === "today") {
    const d = new Date(now);
    d.setHours(23, 59, 0, 0);
    return Math.max(d.getTime(), now + 60_000);
  }
  return now + minutes * 60_000;
}

/** A short line for the room list banner. */
export function focusLine(s: AttentionSettings, now: number, format: (ms: number) => string): string {
  return s.focusUntil == null ? t("focus.on") : t("focus.onUntil", { time: format(s.focusUntil) });
}

// ---------- notification sounds ----------

export interface SoundOption { id: string; label: string }

/** The ids of the setting. "default" is the system sound and "none" is silence. */
export const DEFAULT_SOUND = "default";
export const NO_SOUND = "none";

export const systemSoundId = (name: string) => "system:" + name;
export const builtinSoundId = (id: string) => "builtin:" + id;

/** Sounds that rustyex makes itself. The Rust side has the same list in src-tauri/src/sound.rs. */
export const BUILTIN_SOUNDS: SoundOption[] = [
  { id: builtinSoundId("chime"), get label() { return t("logic.sound.chime"); } },
  { id: builtinSoundId("pop"), get label() { return t("logic.sound.pop"); } },
  { id: builtinSoundId("knock"), get label() { return t("logic.sound.knock"); } },
  { id: builtinSoundId("sparkle"), get label() { return t("logic.sound.sparkle"); } },
];

/** The sound of a space. A missing entry means the default. */
export function spaceSound(s: AttentionSettings, roomId: string): string {
  return s.spaceSounds?.[roomId] || DEFAULT_SOUND;
}

/** Returns the sound map with the choice set. The default removes the entry. */
export function withSpaceSound(s: AttentionSettings, roomId: string, sound: string): Record<string, string> {
  const next = { ...(s.spaceSounds ?? {}) };
  if (!sound || sound === DEFAULT_SOUND) delete next[roomId];
  else next[roomId] = sound;
  return next;
}

/** A readable name for a sound id. */
export function soundLabel(id: string): string {
  if (id === NO_SOUND) return t("sound.none");
  if (id.startsWith("system:")) return id.slice("system:".length);
  const b = BUILTIN_SOUNDS.find((o) => o.id === id);
  return b ? b.label : t("sound.default");
}
