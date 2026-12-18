// Mock of the Spotlight commands for demo mode. Same shape as ../api/spotlight.ts.
// A browser has no Spotlight. The mock keeps the index in memory, so a test can read it.
import type { SpotlightApi } from "../api/spotlight";
import type { SpotlightEntry } from "../spotlight";

const index = new Map<string, SpotlightEntry>();

/** The items that the mock holds. */
export const mockSpotlightItems = (): SpotlightEntry[] => [...index.values()];

export const spotlightMock: SpotlightApi = {
  spotlightIndex: async (entries) => {
    for (const e of entries) index.set(e.kind + ":" + e.id, e);
    return entries.length;
  },
  spotlightRemove: async (items) => { for (const i of items) index.delete(i.kind + ":" + i.id); },
  spotlightClear: async () => { index.clear(); },
};
