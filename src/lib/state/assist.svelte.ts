// State of the local rewrite and translate features. Both use the model of the summaries and run on this computer.
import { api } from "../api";
import { t } from "../i18n.svelte";
import { REWRITE_PRESETS, TRANSLATE_LANGUAGES, targetLanguage, translationKey, type RewritePreset } from "../llm/assistLogic";
import { openSettings } from "../settingsTabs.svelte";
import { i18n } from "../i18n.svelte";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { refreshLlmModel, llm } from "./llm.svelte";

const LANG_KEY = "rustyex.translateLanguage";

/** The language that the user picked for translations. "auto" follows the UI. */
export const translatePref = $state({ language: readLanguage() });

function readLanguage(): string {
  try {
    return localStorage.getItem(LANG_KEY) || "auto";
  } catch {
    return "auto";
  }
}

export function setTranslateLanguage(language: string) {
  translatePref.language = language || "auto";
  try {
    localStorage.setItem(LANG_KEY, translatePref.language);
  } catch {
    // The choice stays for this session.
  }
}

/** The language names of the picker. */
export const languageChoices = TRANSLATE_LANGUAGES;

/** The language that a translation uses now. "auto" follows the UI language. */
export function currentTranslateLanguage(): string {
  return targetLanguage(translatePref.language, i18n.locale);
}

let counter = 0;
const nextId = (p: string) => p + Date.now() + "-" + ++counter;

/** True when the model is on disk. Otherwise it shows a hint with a button for Settings. */
async function modelPresent(): Promise<boolean> {
  await refreshLlmModel();
  if (llm.model?.present) return true;
  notify(t("notice.assist.needModel"), { label: t("notice.openSettings"), run: () => openSettings(app, "advanced") });
  return false;
}

// ---------- rewrite ----------

export interface RewriteState {
  /** The draft key, a room id or a thread id. */
  key: string;
  preset: RewritePreset["id"];
  status: "running" | "review" | "error";
  /** The draft when the rewrite started. */
  original: string;
  result: string;
  error: string;
  jobId: string;
}

export const rewrite = $state({ current: null as RewriteState | null, undo: null as { key: string; text: string } | null });

/** Starts a rewrite of the draft. The result waits for review. */
export async function startRewrite(key: string, preset: RewritePreset["id"], draft: string) {
  if (!draft.trim()) {
    notify(t("notice.assist.writeDraft"));
    return;
  }
  if (rewrite.current?.status === "running") return;
  if (!(await modelPresent())) return;
  const jobId = nextId("rw");
  rewrite.undo = null;
  rewrite.current = { key, preset, status: "running", original: draft, result: "", error: "", jobId };
  try {
    const result = await api.llmRewrite(jobId, preset, draft);
    if (rewrite.current?.jobId !== jobId) return;
    rewrite.current = { ...rewrite.current, status: "review", result };
  } catch (e) {
    if (rewrite.current?.jobId !== jobId) return;
    const msg = errText(e);
    if (msg === "cancelled") rewrite.current = null;
    else rewrite.current = { ...rewrite.current, status: "error", error: msg };
  }
}

/** Stops a running rewrite or drops a result. */
export function discardRewrite() {
  const r = rewrite.current;
  if (r?.status === "running") void api.llmCancel(r.jobId);
  rewrite.current = null;
}

/** Puts the result into the draft. The old draft stays for undo. Returns the new text or null. */
export function acceptRewrite(): { key: string; text: string } | null {
  const r = rewrite.current;
  if (!r || r.status !== "review") return null;
  rewrite.undo = { key: r.key, text: r.original };
  rewrite.current = null;
  return { key: r.key, text: r.result };
}

/** Takes the draft before the rewrite back. Returns it or null. */
export function undoRewrite(): { key: string; text: string } | null {
  const u = rewrite.undo;
  rewrite.undo = null;
  return u;
}

export function clearRewriteUndo() {
  rewrite.undo = null;
}

// ---------- translate ----------

export interface Translation {
  status: "running" | "done" | "error";
  language: string;
  text: string;
  error: string;
}

/** Translations of this session, per message and language. They stay in memory only. */
export const translations = $state<Record<string, Translation>>({});
/** Message ids with a visible translation. Hiding keeps the cache. */
export const shown = $state<Record<string, string>>({});

/** The translation that a message shows now, or null. */
export function translationOf(messageId: string): Translation | null {
  const lang = shown[messageId];
  return lang ? (translations[translationKey(messageId, lang)] ?? null) : null;
}

/** Translates a message into the chosen language. A cached translation shows at once. */
export async function translateMessage(messageId: string, plain: string) {
  const language = currentTranslateLanguage();
  const key = translationKey(messageId, language);
  shown[messageId] = language;
  const cached = translations[key];
  if (cached && (cached.status === "done" || cached.status === "running")) return;
  if (!plain.trim()) {
    delete shown[messageId];
    notify(t("notice.assist.noText"));
    return;
  }
  if (!(await modelPresent())) {
    delete shown[messageId];
    return;
  }
  translations[key] = { status: "running", language, text: "", error: "" };
  try {
    const text = await api.llmTranslate(nextId("tr"), language, plain);
    translations[key] = { status: "done", language, text, error: "" };
  } catch (e) {
    translations[key] = { status: "error", language, text: "", error: errText(e) };
  }
}

/** Hides the translation of a message. The cache stays. */
export function hideTranslation(messageId: string) {
  delete shown[messageId];
}
