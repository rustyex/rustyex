// Mock of the transcribe commands for demo mode. Same shape as ../api/transcribe.ts.
// ?demo&transcribe=ready and ?demo&call=transcribe start with the model on disk. Without them the model is missing.
import type { TranscribeApi } from "../api/transcribe";
import type { ModelStatus, TranscribeEvent, TranscriptHit, TranscriptInfo, TranscriptLine } from "../types";
import { delay, clone, PEOPLE, ME, rooms } from "./core";

const query = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
const flag = query?.get("call") === "transcribe" || query?.get("call") === "captions" ? "ready" : (query?.get("transcribe") ?? null);

const SIZE = 666_664_971;
const model: ModelStatus = {
  id: "parakeet-tdt-0.6b-v3-int8",
  label: "Parakeet TDT 0.6B v3",
  present: flag === "ready",
  sizeBytes: SIZE,
  downloadedBytes: flag === "ready" ? SIZE : 0,
  path: "~/Library/Application Support/dev.rustyex.app/models/parakeet-tdt-0.6b-v3-int8",
};

const listeners = new Set<(e: TranscribeEvent) => void>();
const emit = (e: TranscribeEvent) => listeners.forEach((h) => h(e));

export function mockOnTranscribeEvent(handler: (e: TranscribeEvent) => void): Promise<() => void> {
  listeners.add(handler);
  return Promise.resolve(() => listeners.delete(handler));
}

const SAMPLE_TEXT = [
  "Good morning. Let's start with the release plan.",
  "The deploy for version 2.14 starts at eleven.",
  "I checked the dashboards. The latency looks normal again.",
  "Can we move the migration to next week?",
  "Yes, that works for me. I will update the ticket.",
  "One more point. The customer asked for the notes of this call.",
];

const day = 86_400_000;
const at = (daysAgo: number, hour: number) => {
  const d = new Date(Date.now() - daysAgo * day);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const stem = (d: Date, title: string) => d.toISOString().slice(0, 10) + " " + String(d.getHours()).padStart(2, "0") + "00 " + title;

const saved: { info: TranscriptInfo; lines: TranscriptLine[] }[] = [
  makeSaved(at(1, 10), "Weekly team sync", rooms[0]?.id ?? null, 6),
  makeSaved(at(4, 14), "Design review", null, 4),
];

function makeSaved(d: Date, title: string, roomId: string | null, n: number) {
  const lines = Array.from({ length: n }, (_, i): TranscriptLine => {
    const p = i % 2 === 0 ? ME.displayName : PEOPLE[i % PEOPLE.length].displayName;
    return { start: i * 9, end: i * 9 + 7, speaker: p, source: i % 2 === 0 ? "me" : "remote", text: SAMPLE_TEXT[i % SAMPLE_TEXT.length] };
  });
  const name = stem(d, title) + ".md";
  const text = render(title, d, lines);
  return {
    info: { name, title, started: d.toISOString(), roomId, lines: n, durationSeconds: n * 9, sizeBytes: text.length, path: "~/Library/Application Support/dev.rustyex.app/transcripts/" + name },
    lines,
  };
}

function render(title: string, d: Date, lines: TranscriptLine[]): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const clock = (t: Date) => two(t.getHours()) + ":" + two(t.getMinutes()) + ":" + two(t.getSeconds());
  let s = "# " + title + "\n\nDate: " + d.toISOString().slice(0, 10) + " " + clock(d).slice(0, 5) + "\n\nTranscribed on this computer by rustyex. The text may contain errors.\n\n";
  for (const l of lines) s += "- " + clock(new Date(d.getTime() + l.start * 1000)) + " **" + l.speaker + "**: " + l.text + "\n";
  return s;
}

let session: { id: string; title: string; roomId: string | null; started: Date; lines: TranscriptLine[]; timer: ReturnType<typeof setInterval> | null } | null = null;
let downloadTimer: ReturnType<typeof setInterval> | null = null;
let cancelDownload: (() => void) | null = null;

export const transcribeMock: TranscribeApi = {
  transcribeModelStatus: async () => delay(clone(model), 80),
  transcribeModelDownload: () =>
    new Promise<ModelStatus>((resolve, reject) => {
      if (downloadTimer) return reject("the model download is already running");
      let done = model.downloadedBytes;
      emit({ kind: "progress", downloaded: done, total: SIZE });
      cancelDownload = () => reject("the download was cancelled");
      downloadTimer = setInterval(() => {
        done = Math.min(SIZE, done + SIZE / 30);
        emit({ kind: "progress", downloaded: Math.round(done), total: SIZE });
        if (done >= SIZE) {
          clearInterval(downloadTimer!);
          downloadTimer = null;
          cancelDownload = null;
          model.present = true;
          model.downloadedBytes = SIZE;
          resolve(clone(model));
        }
      }, 100);
    }),
  transcribeModelCancel: async () => {
    if (downloadTimer) clearInterval(downloadTimer);
    downloadTimer = null;
    cancelDownload?.();
    cancelDownload = null;
  },
  transcribeStart: async (title, roomId) => {
    if (session) throw "a transcription is already running";
    if (!model.present) throw "the speech model is not downloaded";
    const id = "t" + Date.now();
    const s = { id, title, roomId, started: new Date(), lines: [] as TranscriptLine[], timer: null as ReturnType<typeof setInterval> | null };
    session = s;
    setTimeout(() => {
      if (session !== s) return;
      emit({ kind: "ready", sessionId: id });
      // Demo lines arrive on a timer. The pushed audio is ignored.
      let i = 0;
      s.timer = setInterval(() => {
        const t = (Date.now() - s.started.getTime()) / 1000;
        const remote = i % 3 !== 0;
        const line: TranscriptLine = {
          start: Math.max(0, t - 3),
          end: t,
          speaker: remote ? PEOPLE[i % PEOPLE.length].displayName : ME.displayName,
          source: remote ? "remote" : "me",
          text: SAMPLE_TEXT[i % SAMPLE_TEXT.length],
        };
        i++;
        s.lines.push(line);
        emit({ kind: "line", sessionId: id, line });
      }, 3_000);
    }, 700);
    return id;
  },
  transcribePush: async (sessionId) => {
    if (!session || session.id !== sessionId) throw "no transcription with this id is running";
  },
  transcribeStop: async (sessionId) => {
    if (!session || session.id !== sessionId) throw "no transcription with this id is running";
    const s = session;
    session = null;
    if (s.timer) clearInterval(s.timer);
    if (s.lines.length === 0) return delay(null, 300);
    const name = stem(s.started, s.title || "Meeting") + ".md";
    const text = render(s.title, s.started, s.lines);
    const info: TranscriptInfo = {
      name, title: s.title, started: s.started.toISOString(), roomId: s.roomId, lines: s.lines.length,
      durationSeconds: (Date.now() - s.started.getTime()) / 1000, sizeBytes: text.length,
      path: "~/Library/Application Support/dev.rustyex.app/transcripts/" + name,
    };
    saved.unshift({ info, lines: s.lines });
    return delay(clone(info), 400);
  },
  transcripts: async () => delay(saved.map((s) => clone(s.info)), 150),
  transcriptRead: async (name) => {
    const s = saved.find((x) => x.info.name === name);
    if (!s) throw "the transcript does not exist";
    return delay(render(s.info.title, new Date(s.info.started), s.lines), 100);
  },
  transcriptReveal: async (name) => {
    if (!saved.some((x) => x.info.name === name)) throw "the transcript does not exist";
    return delay(undefined, 80);
  },
  transcriptSearch: async (query, roomId = null) => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    const hits: TranscriptHit[] = [];
    for (const s of saved) {
      if (roomId && s.info.roomId !== roomId) continue;
      const start = new Date(s.info.started).getTime();
      s.lines.forEach((l, index) => {
        const hay = (l.speaker + " " + l.text).toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return;
        const at = new Date(start + l.start * 1000);
        const two = (n: number) => String(n).padStart(2, "0");
        hits.push({ name: s.info.name, title: s.info.title, started: s.info.started, roomId: s.info.roomId, line: index, time: two(at.getHours()) + ":" + two(at.getMinutes()) + ":" + two(at.getSeconds()), speaker: l.speaker, snippet: l.text.slice(0, 160) });
      });
    }
    return delay(hits.slice(0, 50), 120);
  },
  transcriptShare: async (name, roomId) => {
    const s = saved.find((x) => x.info.name === name);
    if (!s) throw "the transcript does not exist";
    if (!(roomId ?? s.info.roomId)) throw "this transcript has no space. Choose a space to share it to";
    return delay(undefined, 600);
  },
};
