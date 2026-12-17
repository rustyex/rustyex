// Mock of the recordings commands for demo mode. Same shape as ../api/recordings.ts.
import type { RecordingsApi } from "../api/recordings";
import type { RecordingView, WebexSummaryResult, WebexTranscriptView } from "../types";
import { delay, clone, meetings } from "./core";

/** ?demo&recordings=error makes the list fail like a missing scope. ?demo&recordings=empty returns no rows. */
const flag = typeof location !== "undefined" ? new URLSearchParams(location.search).get("recordings") : null;

const day = 86_400_000;
const at = (daysAgo: number, hour: number) => {
  const d = new Date(Date.now() - daysAgo * day);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

const RECORDINGS: RecordingView[] = [
  { id: "rec-1", title: "Weekly team sync", created: at(1, 10), durationSeconds: 2710, sizeBytes: 182_000_000, format: "MP4", hasPlayback: true },
  { id: "rec-2", title: "Design review", created: at(3, 14), durationSeconds: 3540, sizeBytes: 241_000_000, format: "MP4", hasPlayback: true },
  { id: "rec-3", title: "Customer call, Northwind", created: at(8, 9), durationSeconds: 1260, sizeBytes: 21_000_000, format: "MP3", hasPlayback: true },
  { id: "rec-4", title: "Quarterly planning", created: at(15, 13), durationSeconds: 5400, sizeBytes: 612_000_000, format: "MP4", hasPlayback: false },
];

/** ?demo&notes=noscope shows the scope hint. ?demo&notes=empty returns no transcripts. */
const notesFlag = typeof location !== "undefined" ? new URLSearchParams(location.search).get("notes") : null;
const HINT = (scope: string) => "Webex did not allow this. It needs the optional scope " + scope + ". See the login steps in the README.";

const standup = meetings.find((m) => m.id === "mt-0");
const TRANSCRIPTS: WebexTranscriptView[] = [
  { id: "wt-0", meetingId: "wm-0", scheduledMeetingId: "mt-0", seriesId: null, title: "Platform stand-up", started: standup?.start ?? at(0, 9), durationSeconds: 900 },
  { id: "wt-1", meetingId: "wm-1", scheduledMeetingId: null, seriesId: "wser-1", title: "Weekly team sync", started: at(1, 10), durationSeconds: 2710 },
  { id: "wt-2", meetingId: "wm-2", scheduledMeetingId: null, seriesId: null, title: "Design review", started: at(3, 14), durationSeconds: 3540 },
  { id: "wt-3", meetingId: "wm-3", scheduledMeetingId: null, seriesId: null, title: "Customer call, Northwind", started: at(8, 9), durationSeconds: 1260 },
];
const SUMMARIES: Record<string, WebexSummaryResult["summary"]> = {
  "wm-0": { text: "The team went through the open tickets. The deploy waits for the review of the login change.", actionItems: ["Priya reviews the login change before noon.", "Sam moves the deploy to the afternoon."] },
  "wm-1": { text: "The team agreed on the release plan for version 2.14. Latency is normal again. The migration moves to next week.", actionItems: ["Ana updates the release ticket.", "Ben tells the customer about the new date.", "Everyone reads the design notes before Thursday."] },
  "wm-2": { text: "The design review covered the new onboarding screens. Two layouts stay for the user test.", actionItems: ["Jonas prepares both layouts for the test."] },
};
const TEXT = (t: WebexTranscriptView) =>
  t.title + "\n\nAna Costa  00:00:04\nGood morning. Let's start with the plan.\n\nBen Ito  00:00:19\nI checked the dashboards. Latency looks normal again.\n\nAna Costa  00:00:41\nGood. We move the migration to next week.\n";

export const recordingsMock: RecordingsApi = {
  webexTranscripts: async (from, to) => {
    if (notesFlag === "noscope") return delay({ items: [], hint: HINT("meeting:transcripts_read") }, 300);
    if (notesFlag === "empty") return delay({ items: [], hint: null }, 200);
    const f = new Date(from).getTime();
    const e = new Date(to).getTime();
    const items = TRANSCRIPTS.filter((t) => {
      const s = new Date(t.started).getTime();
      return s >= f && s <= e;
    });
    return delay(clone({ items, hint: null }), 300);
  },
  webexTranscriptRead: async (id) => {
    if (notesFlag === "noscope") throw HINT("meeting:transcripts_read");
    const t = TRANSCRIPTS.find((x) => x.id === id);
    if (!t) throw "The transcript does not exist.";
    return delay(TEXT(t), 250);
  },
  webexSummary: async (meetingId) => {
    if (notesFlag === "noscope") return delay({ summary: null, hint: HINT("meeting:summaries_read") }, 300);
    return delay(clone({ summary: SUMMARIES[meetingId] ?? null, hint: null }), 300);
  },
  recordings: async (from, to) => {
    if (flag === "error") {
      await delay(null, 300);
      throw "You do not have access to recordings. Webex answered 403.";
    }
    if (flag === "empty") return delay([], 200);
    const f = new Date(from).getTime();
    const t = new Date(to).getTime();
    const rows = RECORDINGS.filter((r) => {
      const c = new Date(r.created).getTime();
      return c >= f && c <= t;
    });
    return delay(clone(rows), 300);
  },
  recordingPlay: async () => delay(undefined, 100),
  recordingDownload: async (id) => {
    const r = RECORDINGS.find((x) => x.id === id);
    return delay("~/Downloads/" + (r?.title ?? "recording") + "." + (r?.format === "MP3" ? "mp3" : "mp4"), 600);
  },
};
