// Pure logic of the local summaries. The state is in ../state/llm.svelte.ts.
import type { InboxItem } from "../state/inbox";
import type { LlmEvent, UnreadSpaceInput } from "../types";
import { t } from "../i18n.svelte";

/** One summary run as the dialog shows it. */
export interface Job {
  kind: "transcript" | "unread" | "range" | "thread" | "ask";
  title: string;
  /** Null until the first event names the job. */
  id: string | null;
  status: "starting" | "running" | "done" | "error" | "cancelled";
  text: string;
  stage: { done: number; total: number } | null;
  /** File name of the saved summary of a transcript. */
  saved: string | null;
  error: string;
}

export function newJob(kind: Job["kind"], title: string): Job {
  return { kind, title, id: null, status: "starting", text: "", stage: null, saved: null, error: "" };
}

const finished = (j: Job) => j.status === "done" || j.status === "error" || j.status === "cancelled";

/** The job after one event. Events of other jobs and of finished jobs change nothing. */
export function applyJobEvent(job: Job, e: LlmEvent): Job {
  if (e.kind === "progress" || finished(job)) return job;
  if (job.id !== null && job.id !== e.jobId) return job;
  const j: Job = { ...job, id: e.jobId };
  switch (e.kind) {
    case "stage":
      return { ...j, status: "running", stage: { done: e.done, total: e.total } };
    case "text":
      return { ...j, status: "running", text: j.text + e.text };
    case "done":
      return { ...j, status: "done", text: e.text, saved: e.saved, stage: null };
    case "error":
      return { ...j, status: "error", error: e.message, stage: null };
    case "cancelled":
      return { ...j, status: "cancelled", stage: null };
  }
}

/** A short line about the progress. Empty when nothing is known. */
export function stageLabel(job: Job): string {
  if (job.status === "starting") return t("logic.stage.loading");
  if (job.status !== "running" || !job.stage) return "";
  const { done, total } = job.stage;
  if (job.kind !== "transcript") return total > 1 ? t("logic.stage.space", { done: Math.min(done + 1, total), total }) : "";
  return done >= total - 1 ? t("logic.stage.writing") : t("logic.stage.part", { done: done + 1, total: total - 1 });
}

/** At most this many characters of one message go into the prompt. */
const MESSAGE_CHARS = 1000;

/** Groups unread messages by space. The newest space comes first. Messages inside a space are oldest first. */
export function spacesFromItems(
  items: InboxItem[],
  timeLabel: (iso: string) => string,
  /** Turns message Markdown into plain text of at most `max` characters. */
  plain: (markdown: string, max: number) => string,
): UnreadSpaceInput[] {
  const order: string[] = [];
  const by = new Map<string, { title: string; items: InboxItem[] }>();
  for (const i of items) {
    let s = by.get(i.roomId);
    if (!s) {
      s = { title: i.roomTitle, items: [] };
      by.set(i.roomId, s);
      order.push(i.roomId);
    }
    s.items.push(i);
  }
  return order.map((id) => {
    const s = by.get(id)!;
    const sorted = [...s.items].sort((a, b) => a.message.created.localeCompare(b.message.created));
    return {
      title: s.title,
      messages: sorted
        .map((i) => ({
          author: i.message.authorName,
          time: timeLabel(i.message.created),
          text: plain(i.message.text, MESSAGE_CHARS),
          mentionsMe: i.mentionsMe,
        }))
        .filter((m) => m.text.trim() !== ""),
    };
  }).filter((s) => s.messages.length > 0);
}
