import type { MenuItem } from "./Dropdown.svelte";
import type { Availability } from "./bridge/presence";
import type { Duration } from "./state/presence.svelte";

/** The modes that take a duration. */
export type TimedMode = Exclude<Availability, "active">;

export const MODE_NAMES: Record<Availability, string> = { active: "Available", away: "Away", dnd: "Do not disturb" };

/** The durations of the submenu of a mode. "custom" opens the dialog for minutes. */
export const DURATIONS: { label: string; value: Duration | "custom" }[] = [
  { label: "For 30 minutes", value: { minutes: 30 } },
  { label: "For 1 hour", value: { minutes: 60 } },
  { label: "For 2 hours", value: { minutes: 120 } },
  { label: "Until the end of today", value: "today" },
  { label: "For a custom time", value: "custom" },
  { label: "Until I turn it off", value: "forever" },
];

export interface AvailabilityState {
  name: string;
  /** The status line, for example "Away until 14:00". */
  current: string;
  statusText?: string;
  ooo: boolean;
  /** The quiet hours line while quiet hours are active. */
  quietLine: string | null;
  quietEnabled: boolean;
}

export interface AvailabilityActions {
  set: (mode: Availability, d?: Duration) => void;
  custom: (mode: TimedMode) => void;
  openStatus: () => void;
  toggleQuiet: () => void;
}

/** The submenu of a mode. Each row picks one duration. */
export function durationItems(mode: TimedMode, act: AvailabilityActions): MenuItem[] {
  return DURATIONS.map((d) => ({
    label: d.label,
    run: d.value === "custom" ? () => act.custom(mode) : () => act.set(mode, d.value as Duration),
    separatorBefore: d.value === "custom",
  }));
}

/** The avatar menu. Do not disturb and Away open a submenu with the durations, so the top level stays short. */
export function availabilityItems(s: AvailabilityState, act: AvailabilityActions, extra: MenuItem[] = []): MenuItem[] {
  const noop = () => {};
  const out: MenuItem[] = [
    { label: s.name, icon: "users", run: noop, disabled: true },
    { label: "Status is " + s.current, run: noop, disabled: true },
    ...(s.statusText ? [{ label: s.statusText, icon: "chat" as const, run: noop, disabled: true }] : []),
    ...(s.ooo ? [{ label: "Out of office", icon: "calendar" as const, run: noop, disabled: true }] : []),
    ...(s.quietLine ? [{ label: s.quietLine, icon: "moon" as const, run: noop, disabled: true }] : []),
    { label: MODE_NAMES.active, icon: "check", run: () => act.set("active"), separatorBefore: true },
    { label: MODE_NAMES.dnd, icon: "bell-off", run: noop, submenu: durationItems("dnd", act) },
    { label: MODE_NAMES.away, icon: "clock", run: noop, submenu: durationItems("away", act) },
    { label: "Status text and out of office", icon: "calendar", run: act.openStatus, separatorBefore: true },
    { label: s.quietEnabled ? "Turn quiet hours off" : "Turn quiet hours on", icon: "moon", run: act.toggleQuiet },
  ];
  if (extra.length) out.push({ ...extra[0], separatorBefore: true }, ...extra.slice(1));
  return out;
}
