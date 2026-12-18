// Quiet hours. A timer ticks so that the state follows the clock. Local only.
import { app, notify } from "./core.svelte";
import { dndActive } from "./presence.svelte";
import { updateSettings } from "./settings.svelte";
import { formatTime } from "../util";
import { t } from "../i18n.svelte";
import { isQuietAt, quietConfigOf, quietEnd } from "../quietHours";

/** The time of the last tick in ms. Reading it makes a derived value follow the clock. */
export const quietClock = $state({ now: Date.now() });
let timer: ReturnType<typeof setInterval> | undefined;

/** Starts the clock tick. Safe to call more than once. Returns a function that stops it. */
export function startQuietClock(): () => void {
  if (!timer) timer = setInterval(() => { quietClock.now = Date.now(); }, 30_000);
  return () => { clearInterval(timer); timer = undefined; };
}

export const quietEnabled = (): boolean => app.settings.quietHoursEnabled === true;

/** True while the quiet hours are on and the time is inside the range. */
export function quietActive(): boolean {
  return isQuietAt(quietConfigOf(app.settings), new Date(quietClock.now));
}

/** "until 07:00" while it is quiet, else null. */
export function quietUntil(): string | null {
  const end = quietEnd(quietConfigOf(app.settings), new Date(quietClock.now));
  return end ? t("status.quietUntil", { time: formatTime(end.toISOString()) }) : null;
}

/** True when notifications and sounds stay off. Do not disturb and quiet hours both count. */
export function muted(): boolean {
  return dndActive() || quietActive();
}

export function toggleQuietHours() {
  const on = !quietEnabled();
  void updateSettings({ quietHoursEnabled: on });
  notify(on ? t("notify.quietOn") : t("notify.quietOff"));
}
