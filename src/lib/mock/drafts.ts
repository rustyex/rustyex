// Mock of the drafts commands for demo mode. Same shape as ../api/drafts.ts.
import type { DraftsApi } from "../api/drafts";
import type { DraftView } from "../types";

const store = new Map<string, DraftView>([
  ["r-3", { scope: "r-3", markdown: "Postmortem draft: the **cache** was cold after the deploy", updated: Date.now() - 600_000 }],
]);

export const draftsMock: DraftsApi = {
  saveDraft: async (scope, markdown) => {
    if (markdown.trim() === "") store.delete(scope);
    else store.set(scope, { scope, markdown, updated: Date.now() });
  },
  drafts: async () => [...store.values()].sort((a, b) => b.updated - a.updated),
};
