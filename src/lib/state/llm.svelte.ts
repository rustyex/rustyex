// State of the local summaries. The model download, the running job and the dialog.
import { api, onLlmEvent } from "../api";
import { t as tr } from "../i18n.svelte";
import { applyJobEvent, newJob, spacesFromItems, type Job } from "../llm/summaryLogic";
import { rangeSpace, threadSpace, type SummaryRange } from "../llm/assistLogic";
import type { LlmModelStatus, MessageView, RoomView, TranscriptInfo } from "../types";
import { stripMarkdown } from "../markdown";
import { errText, formatWhen } from "../util";
import { notify } from "./core.svelte";
import { unreadOf, type InboxItem } from "./inbox";

export const llm = $state({
  model: null as LlmModelStatus | null,
  downloading: false,
  downloaded: 0,
  total: 0,
  error: "",
  /** The summary dialog shows this job. */
  job: null as Job | null,
  /** True when the job needs the model and the model is missing. */
  needsModel: false,
});

let listening = false;
let cancelRequested = false;

/** Starts the event listener once. */
export function ensureLlmListener() {
  if (listening) return;
  listening = true;
  void onLlmEvent((e) => {
    if (e.kind === "progress") {
      llm.downloaded = e.downloaded;
      llm.total = e.total;
      return;
    }
    if (!llm.job) return;
    llm.job = applyJobEvent(llm.job, e);
    if (cancelRequested && llm.job.id && llm.job.status === "running") sendCancel();
  });
}

export async function refreshLlmModel() {
  ensureLlmListener();
  try {
    llm.model = await api.llmModelStatus();
  } catch (e) {
    llm.error = errText(e);
  }
}

/** Downloads the model. The caller asks the user first. */
export async function downloadLlmModel() {
  if (llm.downloading) return;
  ensureLlmListener();
  llm.downloading = true;
  llm.error = "";
  llm.downloaded = llm.model?.downloadedBytes ?? 0;
  llm.total = llm.model?.sizeBytes ?? 0;
  try {
    llm.model = await api.llmModelDownload();
  } catch (e) {
    llm.error = errText(e);
  } finally {
    llm.downloading = false;
  }
}

export function cancelLlmDownload() {
  void api.llmModelCancel();
}

export async function removeLlmModel() {
  try {
    llm.model = await api.llmModelRemove();
  } catch (e) {
    notify(tr("notice.llm.removeFail", { error: errText(e) }));
  }
}

async function modelReady(): Promise<boolean> {
  await refreshLlmModel();
  return !!llm.model?.present;
}

/** Opens the dialog with a message that the model is missing. */
function askForModel(kind: Job["kind"], title: string) {
  llm.needsModel = true;
  llm.job = newJob(kind, title);
}

async function start(kind: Job["kind"], title: string, run: () => Promise<string>) {
  ensureLlmListener();
  if (!llm.needsModel && llm.job && (llm.job.status === "starting" || llm.job.status === "running")) {
    notify(tr("notice.llm.running"));
    return;
  }
  if (!(await modelReady())) return askForModel(kind, title);
  llm.needsModel = false;
  cancelRequested = false;
  llm.job = newJob(kind, title);
  try {
    const id = await run();
    if (llm.job && llm.job.id === null) llm.job = { ...llm.job, id };
    if (cancelRequested) sendCancel();
  } catch (e) {
    if (llm.job) llm.job = { ...llm.job, status: "error", error: errText(e) };
  }
}

function sendCancel() {
  const id = llm.job?.id;
  if (id) void api.llmCancel(id);
}

/** Stops the running job. A job that has no id yet stops as soon as it gets one. */
export function cancelSummary() {
  const j = llm.job;
  if (!j || (j.status !== "starting" && j.status !== "running")) return;
  cancelRequested = true;
  sendCancel();
}

/** Closes the dialog. A running job stops first. */
export function closeSummary() {
  cancelSummary();
  llm.job = null;
  llm.needsModel = false;
}

export function summarizeTranscript(t: TranscriptInfo) {
  return start("transcript", t.title || tr("notice.meeting"), () => api.llmSummarizeTranscript(t.name));
}

/** Shows the saved summary of a transcript. */
export async function showSavedSummary(t: TranscriptInfo) {
  try {
    const text = await api.llmSummaryRead(t.name);
    if (text === null) {
      notify(tr("notice.llm.noSummary"));
      return;
    }
    llm.needsModel = false;
    llm.job = { ...newJob("transcript", t.title || tr("notice.meeting")), status: "done", text, saved: t.name.replace(/\.md$/, "") + ".summary.md" };
  } catch (e) {
    notify(tr("notice.llm.readSummaryFail", { error: errText(e) }));
  }
}

/** Summarizes the unread messages of one space. It reads the cached messages only. */
export async function summarizeUnreadOfRoom(room: RoomView) {
  let items: InboxItem[];
  try {
    items = unreadOf(room, await api.messages(room.id));
  } catch (e) {
    notify(tr("notice.llm.readMessagesFail", { error: errText(e) }));
    return;
  }
  const spaces = spacesFromItems(items, formatWhen, stripMarkdown);
  if (spaces.length === 0) {
    notify(tr("notice.llm.noUnreadRoom"));
    return;
  }
  return start("unread", room.title, () => api.llmSummarizeUnread(spaces));
}

/** Summarizes the unread messages of the inbox. */
export function summarizeInbox(items: InboxItem[]) {
  const spaces = spacesFromItems(items.filter((i) => !i.message.isMine), formatWhen, stripMarkdown);
  if (spaces.length === 0) {
    notify(tr("notice.llm.noUnread"));
    return;
  }
  return start("unread", spaces.length === 1 ? spaces[0].title : tr("nav.inbox"), () => api.llmSummarizeUnread(spaces));
}

/** Summarizes the cached messages of one space for a time range. */
export async function summarizeRangeOfRoom(room: RoomView, range: SummaryRange) {
  let space;
  try {
    space = rangeSpace(room.title, await api.messages(room.id, true), range, Date.now(), formatWhen, stripMarkdown);
  } catch (e) {
    notify(tr("notice.llm.readMessagesFail", { error: errText(e) }));
    return;
  }
  if (!space) {
    notify(tr("notice.llm.noCached", { phrase: range.phrase }));
    return;
  }
  return start("range", room.title + ", " + range.phrase, () => api.llmSummarizeRange([space], range.phrase));
}

/** Summarizes one thread from the cached messages that the thread panel shows. */
export function summarizeThread(title: string, parent: MessageView, replies: MessageView[]) {
  const space = threadSpace(title, parent, replies, formatWhen, stripMarkdown);
  if (!space) {
    notify(tr("notice.llm.noThreadText"));
    return;
  }
  return start("thread", title, () => api.llmSummarizeThread([space]));
}
