// Mock of the sync commands for demo mode. Same shape as ../api/sync.ts.
import type { SyncApi } from "../api/sync";

export const syncMock: SyncApi = {
  reconcileRoom: async () => 0,
};
