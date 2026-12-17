// Commands of the search area. The mock in ../mock/search.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { FileHit, IndexStatus, SearchFilters, SearchHit } from "../types";

export const searchApi = {
  /** Searches cached messages. The query can carry tokens: from:, in:, before:, after:, has:file. */
  search: (query: string, filters: SearchFilters) => invoke<SearchHit[]>("search", { query, filters }),
  /** Searches file names. An empty query lists the newest files. */
  searchFiles: (query: string, roomId: string | null = null) => invoke<FileHit[]>("search_files", { query, roomId }),
  /** How much history is cached. The call also starts the backfill worker. */
  indexStatus: () => invoke<IndexStatus>("index_status"),
  /** Switches the history backfill on or off. */
  setBackfill: (enabled: boolean) => invoke<void>("set_backfill", { enabled }),
  /** Messages that mention me, newest first, across all rooms. */
  mentions: () => invoke<SearchHit[]>("mentions"),
};

export type SearchApi = typeof searchApi;
