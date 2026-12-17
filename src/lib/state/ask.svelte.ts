// State of Ask. A question over the cached messages with the local model. Nothing leaves the Mac.
import { api, onLlmEvent } from "../api";
import { NO_MATCH } from "../llm/askLogic";
import { applyJobEvent, newJob, type Job } from "../llm/summaryLogic";
import type { AskSource } from "../types";
import { errText } from "../util";
import { refreshLlmModel, llm } from "./llm.svelte";

export const ask = $state({
  question: "",
  /** The space that limits the search, or null for all spaces. */
  roomId: null as string | null,
  /** True while the index search runs. */
  searching: false,
  /** True when the model is missing. */
  needsModel: false,
  sources: [] as AskSource[],
  job: null as Job | null,
});

let listening = false;
let cancelRequested = false;

function ensureListener() {
  if (listening) return;
  listening = true;
  void onLlmEvent((e) => {
    if (!ask.job) return;
    ask.job = applyJobEvent(ask.job, e);
    if (cancelRequested && ask.job.id && ask.job.status === "running") sendCancel();
  });
}

function sendCancel() {
  const id = ask.job?.id;
  if (id) void api.llmCancel(id);
}

/** True while the search or the model works. */
export function askBusy(): boolean {
  return ask.searching || ask.job?.status === "starting" || ask.job?.status === "running";
}

/** Searches the cache for the question, then streams an answer that cites the messages. */
export async function askQuestion(question: string) {
  const q = question.trim();
  if (!q || askBusy()) return;
  ensureListener();
  ask.question = q;
  ask.sources = [];
  ask.job = null;
  ask.needsModel = false;
  cancelRequested = false;
  await refreshLlmModel();
  if (!llm.model?.present) {
    ask.needsModel = true;
    return;
  }
  ask.searching = true;
  let sources: AskSource[];
  try {
    sources = await api.askRetrieve(q, ask.roomId);
  } catch (e) {
    ask.searching = false;
    ask.job = { ...newJob("ask", q), status: "error", error: errText(e) };
    return;
  }
  ask.searching = false;
  if (cancelRequested) {
    ask.job = { ...newJob("ask", q), status: "cancelled" };
    return;
  }
  ask.sources = sources;
  if (sources.length === 0) {
    ask.job = { ...newJob("ask", q), status: "done", text: NO_MATCH };
    return;
  }
  ask.job = newJob("ask", q);
  try {
    const id = await api.llmAsk(q, sources);
    if (ask.job && ask.job.id === null) ask.job = { ...ask.job, id };
    if (cancelRequested) sendCancel();
  } catch (e) {
    if (ask.job) ask.job = { ...ask.job, status: "error", error: errText(e) };
  }
}

/** Stops the search or the answer. An answer that has no job id yet stops as soon as it gets one. */
export function cancelAsk() {
  if (!askBusy()) return;
  cancelRequested = true;
  sendCancel();
}

/** Clears the answer. */
export function resetAsk() {
  cancelAsk();
  ask.job = null;
  ask.sources = [];
  ask.needsModel = false;
}
