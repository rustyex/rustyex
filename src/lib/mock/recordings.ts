// Mock of the recordings commands for demo mode. Same shape as ../api/recordings.ts.
import type { RecordingsApi } from "../api/recordings";
import type { RecordingView } from "../types";
import { delay, clone } from "./core";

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

export const recordingsMock: RecordingsApi = {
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
