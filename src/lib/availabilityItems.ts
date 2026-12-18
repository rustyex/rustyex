import type { MenuItem } from "./Dropdown.svelte";
import type { Availability } from "./bridge/presence";
import type { Duration } from "./state/presence.svelte";
import { t, type MessageKey } from "./i18n.svelte";

/** The modes that take a duration. */
export type TimedMode = Exclude<Availability, "active">;

/** The name of a mode in the UI language. */
export function modeName(mode: Availability): string {
  return t(("status." + mode) as MessageKey);
}

/** The durations of the submenu of a mode. "custom" opens the dialog for minutes. */
export const DURATIONS: { label: MessageKey; value: Duration | "custom" }[] = [
  { label: "status.for30", value: { minutes: 30 } },
  { label: "status.for60", value: { minutes: 60 } },
  { label: "status.for120", value: { minutes: 120 } },
  { label: "status.today", value: "today" },
  { label: "status.custom", value: "custom" },
  { label: "status.forever", value: "forever" },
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
    label: t(d.label),
    run: d.value === "custom" ? () => act.custom(mode) : () => act.set(mode, d.value as Duration),
    separatorBefore: d.value === "custom",
  }));
}

/** The avatar menu. Do not disturb and Away open a submenu with the durations, so the top level stays short. */
export function availabilityItems(s: AvailabilityState, act: AvailabilityActions, extra: MenuItem[] = []): MenuItem[] {
  const noop = () => {};
  const out: MenuItem[] = [
    { label: s.name, icon: "users", run: noop, disabled: true },
    { label: t("status.is", { status: s.current }), run: noop, disabled: true },
    ...(s.statusText ? [{ label: s.statusText, icon: "chat" as const, run: noop, disabled: true }] : []),
    ...(s.ooo ? [{ label: t("status.ooo"), icon: "calendar" as const, run: noop, disabled: true }] : []),
    ...(s.quietLine ? [{ label: s.quietLine, icon: "moon" as const, run: noop, disabled: true }] : []),
    { label: modeName("active"), icon: "check", run: () => act.set("active"), separatorBefore: true },
    { label: modeName("dnd"), icon: "bell-off", run: noop, submenu: durationItems("dnd", act) },
    { label: modeName("away"), icon: "clock", run: noop, submenu: durationItems("away", act) },
    { label: t("status.textAndOoo"), icon: "calendar", run: act.openStatus, separatorBefore: true },
    { label: s.quietEnabled ? t("status.quietOff") : t("status.quietOn"), icon: "moon", run: act.toggleQuiet },
  ];
  if (extra.length) out.push({ ...extra[0], separatorBefore: true }, ...extra.slice(1));
  return out;
}
