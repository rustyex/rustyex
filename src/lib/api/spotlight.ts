// Commands of the Spotlight index. The mock in ../mock/spotlight.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { SpotlightEntry, SpotlightRef } from "../spotlight";

export const spotlightApi = {
  /** Adds or replaces items in the Spotlight index. Returns the count of items that the index got. */
  spotlightIndex: (entries: SpotlightEntry[]) => invoke<number>("spotlight_index", { entries }),
  /** Removes items from the index. */
  spotlightRemove: (items: SpotlightRef[]) => invoke<void>("spotlight_remove", { items }),
  /** Removes every item of the app from the index. */
  spotlightClear: () => invoke<void>("spotlight_clear"),
};

export type SpotlightApi = typeof spotlightApi;
