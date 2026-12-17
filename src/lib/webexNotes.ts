// Matches Webex transcripts to a meeting and sorts them.
import type { MeetingView, WebexTranscriptView } from "./types";

const DAY = 86_400_000;

/**
 * True when a transcript belongs to a calendar meeting.
 * A transcript names the ended instance. The calendar names the scheduled occurrence or the series.
 */
export function transcriptMatchesMeeting(t: WebexTranscriptView, m: Pick<MeetingView, "id" | "seriesId" | "start">): boolean {
  if (t.meetingId === m.id || t.scheduledMeetingId === m.id) return true;
  if (!t.seriesId || t.seriesId !== m.seriesId || !t.started) return false;
  return Math.abs(new Date(t.started).getTime() - new Date(m.start).getTime()) < DAY / 2;
}

/** A newest first copy. Rows without a start time go last. */
export function newestFirst(list: WebexTranscriptView[]): WebexTranscriptView[] {
  return [...list].sort((a, b) => (b.started || "").localeCompare(a.started || ""));
}

/** The range that the notes of one meeting need. */
export function meetingRange(m: Pick<MeetingView, "start" | "end">): { from: string; to: string } {
  return { from: new Date(new Date(m.start).getTime() - DAY).toISOString(), to: new Date(new Date(m.end).getTime() + DAY).toISOString() };
}
