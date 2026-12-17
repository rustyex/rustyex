// Commands of the local language model. The mock in ../mock/llm.ts has the same shape.
// Prompts and answers stay on this computer.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { LlmEvent, LlmModelStatus, UnreadSpaceInput } from "../types";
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
