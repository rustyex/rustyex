// The menu bar item. It follows the unread count, the next meeting and the quiet hours state.
import { api } from "../api";
import type { MeetingView } from "../types";
import { formatTime } from "../util";
import { app } from "./core.svelte";
import { quietClock, quietActive, quietEnabled } from "./quiet.svelte";
import { countedRooms, focusIsActive } from "./attention.svelte";
import { trayInfo, trayLabels, type TrayInfo } from "../trayModel";
import { t } from "../i18n.svelte";

const HOUR = 3_600_000;
const state = $state<{ meetings: MeetingView[] }>({ meetings: [] });
let timer: ReturnType<typeof setInterval> | undefined;

/** Loads the meetings of the next two days. The Meetings view keeps its own list. */
export async function refreshTrayMeetings() {
  const now = Date.now();
  try {
    state.meetings = await api.meetings({ from: new Date(now - HOUR).toISOString(), to: new Date(now + 48 * HOUR).toISOString() });
  } catch {
    // The next refresh tries again.
  }
}

/** Starts the refresh of the meetings. Returns a function that stops it. */
export function startTraySync(): () => void {
  void refreshTrayMeetings();
  timer ??= setInterval(refreshTrayMeetings, 5 * 60_000);
  return () => { clearInterval(timer); timer = undefined; };
}

/** The current content of the menu bar item. The labels follow the UI language. */
export function currentTrayInfo(): TrayInfo {
  // t() without values keeps placeholders such as {title}. Rust fills them.
  const labels = trayLabels((key) => t(key));
  const info = trayInfo({
    // The count must not change with the room filter. Archived and low priority spaces stay out.
    rooms: countedRooms(),
    meetings: state.meetings.length ? state.meetings : app.meetings,
    now: quietClock.now,
    quietEnabled: quietEnabled(),
    quietActive: quietActive(),
    focusActive: focusIsActive(),
    formatTime,
  });
  return { ...info, labels };
}
