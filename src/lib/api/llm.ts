// Commands of the local language model. The mock in ../mock/llm.ts has the same shape.
// Prompts and answers stay on this computer.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { AskSource, LlmEvent, LlmModelStatus, UnreadSpaceInput } from "../types";
import { mockOnLlmEvent } from "../mock/llm";
import { isTauri } from "./tauri";

export const llmApi = {
  /** Whether the summary model is on disk, with its size and license. */
  llmModelStatus: () => invoke<LlmModelStatus>("llm_model_status"),
  /** Downloads the model. Progress comes as "progress" events. Call it only after the user agreed. */
  llmModelDownload: () => invoke<LlmModelStatus>("llm_model_download"),
  /** Stops a running model download. */
  llmModelCancel: () => invoke<void>("llm_model_cancel"),
  /** Deletes the downloaded model. */
  llmModelRemove: () => invoke<LlmModelStatus>("llm_model_remove"),
  /** Summarizes a saved transcript and saves the Markdown next to it. Returns the job id. Events follow. */
  llmSummarizeTranscript: (name: string) => invoke<string>("llm_summarize_transcript", { name }),
  /** Summarizes unread messages that were read from the cache. Returns the job id. Events follow. */
  llmSummarizeUnread: (spaces: UnreadSpaceInput[]) => invoke<string>("llm_summarize_unread", { spaces }),
  /** Summarizes cached messages of a time range. The label reads like "the last hour". Returns the job id. Events follow. */
  llmSummarizeRange: (spaces: UnreadSpaceInput[], label: string) => invoke<string>("llm_summarize_range", { spaces, label }),
  /** Summarizes the cached messages of one thread. Returns the job id. Events follow. */
  llmSummarizeThread: (spaces: UnreadSpaceInput[]) => invoke<string>("llm_summarize_thread", { spaces }),
  /** Rewrites a draft with a preset id. The caller picks the job id. Returns the new text. */
  llmRewrite: (jobId: string, preset: string, text: string) => invoke<string>("llm_rewrite", { jobId, preset, text }),
  /** Translates a message into a language such as "German". The caller picks the job id. Returns the translation. */
  llmTranslate: (jobId: string, language: string, text: string) => invoke<string>("llm_translate", { jobId, language, text }),
  /** Looks for a meeting in the newest chat lines. The answer is JSON with a hint, or "null". now is local "YYYY-MM-DD HH:MM". */
  llmExtractMeeting: (jobId: string, lines: { author: string; text: string }[], now: string) => invoke<string>("llm_extract_meeting", { jobId, lines, now }),
  /** Finds cached messages for a question with the full text index. Optionally limited to one space. */
  askRetrieve: (question: string, roomId: string | null = null) => invoke<AskSource[]>("ask_retrieve", { question, roomId }),
  /** Answers a question with the messages of askRetrieve. Citations like [2] name a message by its place from 1. Returns the job id. Events follow. */
  llmAsk: (question: string, sources: AskSource[]) => invoke<string>("llm_ask", { question, sources }),
  /** Stops a running summary. A "cancelled" event follows. */
  llmCancel: (jobId: string) => invoke<void>("llm_cancel", { jobId }),
  /** The saved summary of a transcript, or null. */
  llmSummaryRead: (name: string) => invoke<string | null>("llm_summary_read", { name }),
};

export type LlmApi = typeof llmApi;

/** Listens to model download progress and summary events. */
export function onLlmEvent(handler: (e: LlmEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return mockOnLlmEvent(handler);
  return listen<LlmEvent>("llm-event", (e) => handler(e.payload));
}
