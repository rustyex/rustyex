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
  /** Texts of the menu and of the notifications that Rust shows, in the UI language. Rust falls back to English. */
  labels?: TrayLabels;
}

/** The texts that Rust shows. Placeholders such as {title} stay in the text and Rust fills them. */
export interface TrayLabels {
  open: string;
  join: string;
  newMessage: string;
  palette: string;
  quiet: string;
  focus: string;
  quit: string;
  next: string;
  nextUntimed: string;
  noMeetings: string;
  unread: string;
  focusOn: string;
  meetingSoon: string;
  meetingClick: string;
  reminder: string;
  reminderMissed: string;
  messageDeleted: string;
  replyFailed: string;
}

/** The catalog key of each text in TrayLabels. */
export const TRAY_LABEL_KEYS = {
  open: "tray.open",
  join: "tray.join",
  newMessage: "tray.newMessage",
  palette: "tray.palette",
  quiet: "tray.quiet",
  focus: "tray.focus",
  quit: "tray.quit",
  next: "tray.next",
  nextUntimed: "tray.nextUntimed",
  noMeetings: "tray.noMeetings",
  unread: "tray.unread",
  focusOn: "tray.focusOn",
  meetingSoon: "tray.meetingSoon",
  meetingClick: "tray.meetingClick",
  reminder: "tray.reminder",
  reminderMissed: "tray.reminderMissed",
  messageDeleted: "tray.messageDeleted",
  replyFailed: "tray.replyFailed",
} as const satisfies Record<keyof TrayLabels, string>;

/** Builds the labels with a lookup that keeps the placeholders, for example the raw catalog text. */
export function trayLabels(text: (key: (typeof TRAY_LABEL_KEYS)[keyof TrayLabels]) => string): TrayLabels {
  const out = {} as TrayLabels;
  for (const [field, key] of Object.entries(TRAY_LABEL_KEYS) as [keyof TrayLabels, (typeof TRAY_LABEL_KEYS)[keyof TrayLabels]][]) out[field] = text(key);
  return out;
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
