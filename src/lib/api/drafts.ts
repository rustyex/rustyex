// Commands of the drafts area. The mock in ../mock/drafts.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { DraftView } from "../types";

export const draftsApi = {
  saveDraft: (scope: string, markdown: string) => invoke<void>("save_draft", { scope, markdown }),
  drafts: () => invoke<DraftView[]>("drafts"),
};

export type DraftsApi = typeof draftsApi;
