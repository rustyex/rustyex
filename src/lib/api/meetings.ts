// Commands of the meetings area. The mock in ../mock/meetings.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { MeetingScope, MeetingView, NewMeeting, RoomMeetingInfo } from "../types";

export const meetingsApi = {
  // Meetings
  /** Scheduled meetings sorted by start. Without a range, from one hour ago to seven days ahead. */
  meetings: (range?: { from: string; to: string }) => invoke<MeetingView[]>("meetings", { from: range?.from ?? null, to: range?.to ?? null }),
  roomMeetingInfo: (roomId: string) => invoke<RoomMeetingInfo>("room_meeting_info", { roomId }),
  createMeeting: (input: NewMeeting) => invoke<MeetingView>("create_meeting", { input }),
  /** The scope in the input picks the occurrence or the series. */
  updateMeeting: (meetingId: string, input: NewMeeting) => invoke<MeetingView>("update_meeting", { meetingId, input }),
  cancelMeeting: (meetingId: string, scope: MeetingScope = "occurrence", sendEmail = true) =>
    invoke<void>("cancel_meeting", { meetingId, scope, sendEmail }),
  /** Meetings that start within one minute. Each meeting is returned once. */
  dueMeetingReminders: () => invoke<MeetingView[]>("due_meeting_reminders"),
};

export type MeetingsApi = typeof meetingsApi;
