// Text of the SDK install helper in Settings, Advanced. It reads the result of the file check.
import type { SdkFileStatus } from "./api/sdk";
import { t } from "./i18n.svelte";

export type HelperTone = "ok" | "warn" | "bad" | "idle";

export interface HelperVerdict {
  tone: HelperTone;
  text: string;
}

/** The file name that rustyex loads. It matches SDK_FILE_NAME in src-tauri/src/commands/sdk.rs. */
export const SDK_FILE_NAME = "webex-sdk.js";

/**
 * True when the helper should check the folder by itself. It checks once when no result is there.
 * A failed check waits for the button, so a lasting error does not start a loop of checks.
 */
export function needsAutoCheck(bundled: boolean, status: SdkFileStatus | null, checking: boolean, error: string | null): boolean {
  return !bundled && !status && !checking && error === null;
}

/** Tells the user what the last check found and what to do next. */
export function sdkHelperVerdict(status: SdkFileStatus | null, checking: boolean, error: string | null = null): HelperVerdict {
  if (error) return { tone: "bad", text: t("logic.sdk.failed", { error }) };
  if (checking && !status) return { tone: "idle", text: t("logic.sdk.checking") };
  if (!status) return { tone: "idle", text: t("logic.sdk.notChecked") };
  if (status.valid) {
    const head = status.version ? t("logic.sdk.found") + " " + t("logic.sdk.version", { version: status.version }) : t("logic.sdk.found");
    if (!status.tested) return { tone: "warn", text: head + " " + t("logic.sdk.untested") };
    return { tone: "ok", text: head + " " + t("logic.sdk.ready") };
  }
  if (status.exists) return { tone: "bad", text: t("logic.sdk.unusable", { problem: status.problem ?? "" }) };
  return { tone: "warn", text: t("logic.sdk.missing", { file: SDK_FILE_NAME }) };
}
