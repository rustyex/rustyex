// Mock of the meetings commands for demo mode. Same shape as ../api/meetings.ts.
import type { MeetingView, RoomMeetingInfo } from "../types";
import type { MeetingsApi } from "../api/meetings";
import { meetings, delay, clone } from "./core";

let seq = 1;
const fromInput = (id: string, i: Parameters<MeetingsApi["createMeeting"]>[0]): MeetingView => ({
  id, title: i.title, start: i.start, end: i.end,
  webLink: "https://example.webex.com/meet/" + id,
  hostDisplayName: "You", meetingNumber: "2559 " + (100 + seq) + " 000", roomId: i.roomId ?? null,
  seriesId: i.recurrence ? "series-" + id : null, timezone: i.timezone ?? null, recurrence: i.recurrence ?? null,
  sipAddress: null, agenda: i.agenda ?? null,
});
const sortAll = () => meetings.sort((a, b) => a.start.localeCompare(b.start));

export const meetingsMock: MeetingsApi = {
  meetings: (range) => {
    const list = range ? meetings.filter((m) => m.end >= range.from && m.start <= range.to) : meetings;
    return delay(clone(list), 200);
  },
  roomMeetingInfo: async (roomId) => {
    const info: RoomMeetingInfo = { meetingLink: "https://example.webex.com/meet/" + roomId, sipAddress: null, meetingNumber: null };
    return delay(info, 150);
  },
  createMeeting: async (input) => {
    const m = fromInput("mt-new-" + seq++, input);
    meetings.push(m);
    sortAll();
    return delay(clone(m), 250);
  },
  updateMeeting: async (meetingId, input) => {
    const i = meetings.findIndex((m) => m.id === meetingId);
    if (i < 0) throw "Meeting not found.";
    meetings[i] = { ...fromInput(meetingId, input), webLink: meetings[i].webLink, meetingNumber: meetings[i].meetingNumber, seriesId: meetings[i].seriesId ?? null };
    sortAll();
    return delay(clone(meetings[i]), 250);
  },
  cancelMeeting: async (meetingId, scope = "occurrence") => {
    const target = meetings.find((m) => m.id === meetingId);
    const series = scope === "series" ? target?.seriesId : null;
    for (let i = meetings.length - 1; i >= 0; i--) {
      if (meetings[i].id === meetingId || (series && meetings[i].seriesId === series)) meetings.splice(i, 1);
    }
    return delay(undefined, 200);
  },
  dueMeetingReminders: () => delay([], 50),
};
