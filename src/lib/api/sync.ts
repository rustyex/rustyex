// Commands of the sync area. The mock in ../mock/sync.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export const syncApi = {
  /** Pages the room from the server and deletes cached messages that the server no longer has. Returns the number removed. */
  reconcileRoom: (roomId: string) => invoke<number>("reconcile_room", { roomId }),
};

export type SyncApi = typeof syncApi;
