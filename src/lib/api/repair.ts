// Commands that repair the local data. The mock in ../mock/repair.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export interface RepairInfo { messages: number; rooms: number; files: number; dbBytes: number }
export interface SearchRebuild { messages: number; files: number; people: number }
export interface UnreadRecount { roomsWithUnread: number; totalUnread: number; markersAdded: number }

export const repairApi = {
  /** Size of the cache. */
  repairInfo: () => invoke<RepairInfo>("repair_info"),
  /** Rebuilds the full text search indexes. */
  repairRebuildSearch: () => invoke<SearchRebuild>("repair_rebuild_search"),
  /** Counts unread again from the read markers. */
  repairRecountUnread: () => invoke<UnreadRecount>("repair_recount_unread"),
  /** Deletes the cached messages. Returns the number of deleted messages. */
  repairClearCache: () => invoke<number>("repair_clear_cache"),
};

export type RepairApi = typeof repairApi;
