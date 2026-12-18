// Mock of the language model commands for demo mode. Same shape as ../api/llm.ts.
// ?demo&llm=ready starts with the model on disk. Without it the model is missing.
import type { LlmApi } from "../api/llm";
import type { AskSource, LlmEvent, LlmModelStatus } from "../types";
import { NOT_FOUND, askKeywords, askScore } from "../llm/askLogic";
import { clone, delay, rooms, store } from "./core";
import { transcribeMock } from "./transcribe";
import { appDataPath } from "../platform";

const query = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
const ready = query?.get("llm") === "ready";

const SIZE = 2_497_280_256;
const model: LlmModelStatus = {
  id: "qwen3-4b-q4_k_m",
  label: "Qwen3 4B",
  present: ready,
  sizeBytes: SIZE,
  downloadedBytes: ready ? SIZE : 0,
  path: appDataPath(["models", "qwen3-4b-q4_k_m"]),
  license: "Apache-2.0",
  licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
  sourceUrl: "https://huggingface.co/Qwen/Qwen3-4B-GGUF",
};

const listeners = new Set<(e: LlmEvent) => void>();
const emit = (e: LlmEvent) => listeners.forEach((h) => h(e));

export function mockOnLlmEvent(handler: (e: LlmEvent) => void): Promise<() => void> {
  listeners.add(handler);
  return Promise.resolve(() => listeners.delete(handler));
}

let downloadTimer: ReturnType<typeof setInterval> | null = null;
let cancelDownload: (() => void) | null = null;
let job: { id: string; timer: ReturnType<typeof setInterval> } | null = null;
const summaries = new Map<string, string>();
/** Ids of short jobs (rewrite, translate) that run now. */
const busy = new Set<string>();
const cancelled = new Set<string>();

/** Waits like a short model run. Rejects when the job is cancelled meanwhile. */
async function sleepOrCancel(jobId: string, ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
  if (cancelled.delete(jobId)) throw "cancelled";
}

/** Plays an answer word by word, like the real model. */
function play(text: string, saved: string | null, afterDone?: () => void): string {
  if (job) throw "a summary is already running";
  const id = "j" + Date.now();
  const words = text.split(/(?<= )/);
  let i = 0;
  const timer = setInterval(() => {
    if (i < words.length) {
      emit({ kind: "text", jobId: id, text: words[i++] });
      return;
    }
    clearInterval(timer);
    job = null;
    afterDone?.();
    emit({ kind: "done", jobId: id, text, saved });
  }, 35);
  job = { id, timer };
  return id;
}

const TRANSCRIPT_SUMMARY = (title: string, lines: number) =>
  "## Summary\nThe team met for " + title + " and went through the release plan. The deploy of version 2.14 starts at eleven. The latency is normal again. The migration moves to next week. The notes had " + lines + " lines.\n\n" +
  "## Decisions\n- Ship version 2.14 without the migration.\n- Move the migration to next week.\n\n" +
  "## Action items\n- Priya: update the ticket for the migration.\n- Unknown: send the notes of the call to the customer.";

/** A small stand in for the model. It reads "tomorrow", a weekday and a time like "at 3". */
function mockMeetingHint(lines: { author: string; text: string }[], now: string) {
  const line = [...lines].reverse().find((l) => /\b(meet|call|sync|meeting)\b/i.test(l.text));
  if (!line) return null;
  const base = new Date(now.replace(" ", "T"));
  const t = line.text.toLowerCase();
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  const wd = days.findIndex((w) => t.includes(w));
  if (t.includes("tomorrow")) d.setDate(d.getDate() + 1);
  else if (wd >= 0) d.setDate(d.getDate() + (((wd - d.getDay() + 7) % 7) || 7));
  const hit = /\bat (\d{1,2})(?::(\d{2}))?\s?(am|pm)?/.exec(t);
  let time: string | null = null;
  if (hit) {
    let h = Number(hit[1]);
    if (hit[3] === "pm" && h < 12) h += 12;
    else if (!hit[3] && h >= 1 && h <= 7) h += 12;
    time = String(h).padStart(2, "0") + ":" + (hit[2] ?? "00");
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const known = t.includes("tomorrow") || wd >= 0;
  return {
    title: "Meeting",
    date: known ? d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) : null,
    time,
    minutes: /\bhour\b/.test(t) ? 60 : 30,
    people: [...new Set(lines.map((l) => l.author))],
  };
}

export const llmMock: LlmApi = {
  llmModelStatus: async () => delay(clone(model), 80),
  llmModelDownload: () =>
    new Promise((resolve, reject) => {
      if (downloadTimer) return reject("the model download is already running");
      let done = model.downloadedBytes;
      emit({ kind: "progress", downloaded: done, total: SIZE });
      cancelDownload = () => reject("cancelled");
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
  llmModelCancel: async () => {
    if (downloadTimer) clearInterval(downloadTimer);
    downloadTimer = null;
    cancelDownload?.();
    cancelDownload = null;
  },
  llmModelRemove: async () => {
    if (job) throw "a summary is running";
    model.present = false;
    model.downloadedBytes = 0;
    return delay(clone(model), 100);
  },
  llmSummarizeTranscript: async (name) => {
    if (!model.present) throw "the language model is not downloaded";
    const all = await transcribeMock.transcripts();
    const t = all.find((x) => x.name === name);
    if (!t) throw "the transcript does not exist";
    const text = TRANSCRIPT_SUMMARY(t.title || "the meeting", t.lines);
    return play(text, name.replace(/\.md$/, "") + ".summary.md", () => summaries.set(name, "# Summary of " + t.title + "\n\n" + text + "\n"));
  },
  llmSummarizeUnread: async (spaces) => {
    if (!model.present) throw "the language model is not downloaded";
    if (spaces.length === 0) throw "there are no unread messages to summarize";
    const text = spaces
      .map((s) => (spaces.length > 1 ? "### " + s.title + "\n\n" : "") + s.messages.length + " new " + (s.messages.length === 1 ? "message" : "messages") + " in " + s.title + ". " + (s.messages[s.messages.length - 1]?.author ?? "Someone") + " wrote last.\n- " + (s.messages.some((m) => m.mentionsMe) ? "A message mentions you." : "Nothing asks for a reply."))
      .join("\n\n");
    return play(text, null);
  },
  llmSummarizeRange: async (spaces, label) => {
    if (!model.present) throw "the language model is not downloaded";
    if (spaces.length === 0) throw "there are no messages to summarize";
    const text = spaces
      .map((s) => (spaces.length > 1 ? "### " + s.title + "\n\n" : "") + "In " + label + ", " + s.messages.length + " " + (s.messages.length === 1 ? "message" : "messages") + " arrived in " + s.title + ". The team talked about the release and the migration.\n- Decision: ship without the migration.\n- Question: who updates the ticket?")
      .join("\n\n");
    return play(text, null);
  },
  llmSummarizeThread: async (spaces) => {
    if (!model.present) throw "the language model is not downloaded";
    const s = spaces[0];
    if (!s || s.messages.length === 0) throw "there are no messages to summarize";
    return play("The thread in " + s.title + " has " + s.messages.length + " " + (s.messages.length === 1 ? "message" : "messages") + ". " + s.messages[0].author + " started it.\n- Open question: who owns the next step?", null);
  },
  llmRewrite: async (jobId, preset, text) => {
    if (!model.present) throw "the language model is not downloaded";
    if (busy.size > 0) throw "the language model is busy";
    busy.add(jobId);
    try {
      await sleepOrCancel(jobId, 700);
    } finally {
      busy.delete(jobId);
    }
    const t = text.trim();
    switch (preset) {
      case "spelling": return t.replace(/\bteh\b/gi, "the").replace(/\btomorow\b/gi, "tomorrow").replace(/\bu\b/g, "you").replace(/^([a-z])/, (c) => c.toUpperCase());
      case "shorter": return t.split(/(?<=[.!?])\s+/)[0].split(",")[0].replace(/[.,]?$/, ".");
      case "formal": return "Dear colleague,\n\n" + t.replace(/^hey\b,?\s*/i, "") + "\n\nKind regards";
      default: return "Hi there! " + t + " Thanks a lot!";
    }
  },
  llmTranslate: async (jobId, language, text) => {
    if (!model.present) throw "the language model is not downloaded";
    if (busy.size > 0) throw "the language model is busy";
    busy.add(jobId);
    try {
      await sleepOrCancel(jobId, 600);
    } finally {
      busy.delete(jobId);
    }
    return "[" + language + "] " + text.trim();
  },
  llmExtractMeeting: async (jobId, lines, now) => {
    if (!model.present) throw "the language model is not downloaded";
    if (busy.size > 0) throw "the language model is busy";
    busy.add(jobId);
    try {
      await sleepOrCancel(jobId, 800);
    } finally {
      busy.delete(jobId);
    }
    return JSON.stringify(mockMeetingHint(lines, now));
  },
  askRetrieve: async (question, roomId = null) => {
    const words = askKeywords(question);
    if (words.length === 0) return delay([], 150);
    const found: { s: AskSource; score: number; created: string }[] = [];
    for (const room of rooms) {
      if (roomId && room.id !== roomId) continue;
      for (const m of store.get(room.id) ?? []) {
        const score = askScore(m.text, words);
        if (score === 0) continue;
        const text = m.text.split(/\s+/).join(" ").slice(0, 600);
        found.push({ score, created: m.created, s: { roomId: room.id, space: room.title, messageId: m.id, parentId: m.parentId, author: m.authorName, date: m.created.slice(0, 10) + " " + m.created.slice(11, 16), text } });
      }
    }
    found.sort((a, b) => b.score - a.score || b.created.localeCompare(a.created));
    const top = found.slice(0, 40).sort((a, b) => a.created.localeCompare(b.created));
    return delay(top.map((x) => x.s), 250);
  },
  llmAsk: async (question, sources) => {
    if (!model.present) throw "the language model is not downloaded";
    if (!question.trim()) throw "the question is empty";
    const text = sources.length === 0
      ? NOT_FOUND
      : sources.slice(0, 3).map((s, i) => s.author + " wrote in " + s.space + " on " + s.date.slice(0, 10) + ": " + s.text.slice(0, 80).replace(/[.\s]+$/, "") + " [" + (i + 1) + "].").join(" ");
    return play(text, null);
  },
  llmCancel: async (jobId) => {
    cancelled.add(jobId);
    if (!job || job.id !== jobId) return;
    clearInterval(job.timer);
    job = null;
    emit({ kind: "cancelled", jobId });
  },
  llmSummaryRead: async (name) => delay(summaries.get(name) ?? null, 80),
};
