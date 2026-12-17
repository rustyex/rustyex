// Types of the meetings area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

export interface MeetingView {
  id: string; title: string; start: string; end: string; webLink: string;
  hostDisplayName: string | null; meetingNumber: string | null; roomId: string | null;
  /** Set when the meeting is one occurrence of a recurring series. */
  seriesId?: string | null;
  timezone?: string | null;
  /** RFC 2445 rule such as FREQ=WEEKLY;COUNT=4. */
  recurrence?: string | null;
  sipAddress?: string | null;
  agenda?: string | null;
}

export interface RoomMeetingInfo { meetingLink: string | null; sipAddress: string | null; meetingNumber: string | null }

export type MeetingScope = "occurrence" | "series";

/** Input of createMeeting and updateMeeting. Times are ISO 8601 strings in UTC. */
export interface NewMeeting {
  title: string;
  start: string;
  end: string;
  /** IANA name such as Europe/Berlin. */
  timezone?: string | null;
  /** RFC 2445 rule. Null or missing means a single meeting. */
  recurrence?: string | null;
  agenda?: string | null;
  roomId?: string | null;
  /** Email addresses. Webex takes them on create only. */
  invitees?: string[];
  scope?: MeetingScope | null;
  /** Mail the invitees. Defaults to true. */
  sendEmail?: boolean | null;
}
