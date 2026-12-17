import { describe, expect, it } from "vitest";
import { meetingRange, newestFirst, transcriptMatchesMeeting } from "./webexNotes";
import type { WebexTranscriptView } from "./types";

const t = (o: Partial<WebexTranscriptView>): WebexTranscriptView => ({
  id: "t", meetingId: null, scheduledMeetingId: null, seriesId: null, title: "x", started: "2026-12-15T10:00:00Z", durationSeconds: null, ...o,
});
const m = { id: "ser1_20261215T100000Z", seriesId: "ser1", start: "2026-12-15T10:00:00Z" };

describe("transcriptMatchesMeeting", () => {
  it("matches the scheduled id and the instance id", () => {
    expect(transcriptMatchesMeeting(t({ scheduledMeetingId: m.id }), m)).toBe(true);
    expect(transcriptMatchesMeeting(t({ meetingId: m.id }), m)).toBe(true);
  });
  it("matches a series occurrence on the same day only", () => {
    expect(transcriptMatchesMeeting(t({ seriesId: "ser1" }), m)).toBe(true);
    expect(transcriptMatchesMeeting(t({ seriesId: "ser1", started: "2026-12-08T10:00:00Z" }), m)).toBe(false);
  });
  it("does not match another series or a missing time", () => {
    expect(transcriptMatchesMeeting(t({ seriesId: "ser2" }), m)).toBe(false);
    expect(transcriptMatchesMeeting(t({ seriesId: "ser1", started: "" }), m)).toBe(false);
  });
});

describe("newestFirst and meetingRange", () => {
  it("sorts by start and keeps the input", () => {
    const a = t({ id: "a", started: "2026-12-01T00:00:00Z" });
    const b = t({ id: "b", started: "2026-12-10T00:00:00Z" });
    const input = [a, b];
    expect(newestFirst(input).map((x) => x.id)).toEqual(["b", "a"]);
    expect(input[0].id).toBe("a");
  });
  it("adds a day on both sides", () => {
    const r = meetingRange({ start: "2026-12-15T10:00:00Z", end: "2026-12-15T11:00:00Z" });
    expect(r.from).toBe("2026-12-14T10:00:00.000Z");
    expect(r.to).toBe("2026-12-16T11:00:00.000Z");
  });
});
