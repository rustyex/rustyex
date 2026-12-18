import { api } from "../api";
import { app, notify } from "./core.svelte";
import { t } from "../i18n.svelte";
import { errText } from "../util";
import { refreshOutbox, startOutbox } from "./outbox.svelte";
import type { UploadFile } from "../types";

// ---------- drafts ----------

/** The text that the store holds for each scope. It stops needless saves. */
const saved = new Map<string, string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let loading: Promise<void> | null = null;

/** Loads the saved drafts once. A draft that the user already typed in this session wins. */
export function loadDrafts(): Promise<void> {
  loading ??= api
    .drafts()
    .then((list) => {
      for (const d of list) {
        saved.set(d.scope, d.markdown);
        if (app.drafts[d.scope] === undefined) app.drafts[d.scope] = d.markdown;
      }
    })
    .catch((e) => {
      loading = null;
      console.warn("Could not load drafts.", errText(e));
    });
  return loading;
}

/** Saves the draft of a scope after a short pause. */
export function persistDraft(scope: string, markdown: string) {
  if ((saved.get(scope) ?? "") === markdown) return;
  clearTimeout(timers.get(scope));
  timers.set(
    scope,
    setTimeout(() => {
      timers.delete(scope);
      saved.set(scope, markdown);
      api.saveDraft(scope, markdown).catch((e) => console.warn("Could not save the draft.", errText(e)));
    }, 400),
  );
}

/** True when the scope has a draft with text. */
export function hasDraft(scope: string): boolean {
  return (app.drafts[scope] ?? "").trim().length > 0;
}

// ---------- send later ----------

/** Puts a message into the outbox. It goes out at `due`. Returns true when the outbox took it. */
export async function sendLater(roomId: string, parentId: string | null, markdown: string, files: UploadFile[], due: Date): Promise<boolean> {
  try {
    await api.queueMessage(roomId, parentId, markdown, files, due.toISOString());
    void startOutbox();
    void refreshOutbox();
    return true;
  } catch (e) {
    notify(t("notice.drafts.scheduleFail", { error: errText(e) }));
    return false;
  }
}
