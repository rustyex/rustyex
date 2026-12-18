// What the menu bar item shows. The logic is pure, so unit tests can call it without a DOM.
import type { MeetingView } from "./types";

export interface TrayInfo {
  unread: number;
  nextTitle: string | null;
  nextTime: string | null;
  nextLink: string | null;
  quietEnabled: boolean;
  quietActive: boolean;
  /** Focus mode is on. The unread count already follows it. */
  focusActive: boolean;
}

/** The first meeting that has not ended. A meeting that runs now counts, so Join stays available. */
export function nextMeeting<M extends Pick<MeetingView, "start" | "end">>(meetings: M[], now: number): M | null {
  let best: M | null = null;
  for (const m of meetings) {
    if (Date.parse(m.end) <= now) continue;
    if (!best || Date.parse(m.start) < Date.parse(best.start)) best = m;
  }
  return best;
}

/** The same count as the dock badge. Muted spaces and spaces with notifications off stay out. */
export function trayUnread(rooms: { unreadCount: number; muted: boolean; notify?: string }[]): number {
  return rooms.reduce((n, r) => n + (!r.muted && r.notify !== "off" ? Math.max(0, r.unreadCount) : 0), 0);
}

export function trayInfo(args: {
  rooms: { unreadCount: number; muted: boolean; notify?: string }[];
  meetings: MeetingView[];
  now: number;
  quietEnabled: boolean;
  quietActive: boolean;
  focusActive?: boolean;
  formatTime: (iso: string) => string;
}): TrayInfo {
  const next = nextMeeting(args.meetings, args.now);
  return {
    unread: trayUnread(args.rooms),
    nextTitle: next?.title ?? null,
    nextTime: next ? args.formatTime(next.start) : null,
    nextLink: next?.webLink || null,
    quietEnabled: args.quietEnabled,
    quietActive: args.quietActive,
    focusActive: args.focusActive === true,
  };
}
