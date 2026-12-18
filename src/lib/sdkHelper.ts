// Text of the SDK install helper in Settings, Advanced. It reads the result of the file check.
import type { SdkFileStatus } from "./api/sdk";

export type HelperTone = "ok" | "warn" | "bad" | "idle";

export interface HelperVerdict {
  tone: HelperTone;
  text: string;
}

/** The file name that rustyex loads. It matches SDK_FILE_NAME in src-tauri/src/commands/sdk.rs. */
export const SDK_FILE_NAME = "webex-sdk.js";

/** Tells the user what the last check found and what to do next. */
export function sdkHelperVerdict(status: SdkFileStatus | null, checking: boolean, error: string | null = null): HelperVerdict {
  if (error) return { tone: "bad", text: "The check failed. " + error };
  if (checking && !status) return { tone: "idle", text: "Checking the folder." };
  if (!status) return { tone: "idle", text: "Not checked yet." };
  if (status.valid) {
    const version = status.version ? "Version " + status.version + ". " : "";
    if (!status.tested) return { tone: "warn", text: "Found. " + version + "rustyex was tested with another version, so calls may not work." };
    return { tone: "ok", text: "Found. " + version + "The SDK features are ready. Turn on Join meetings in rustyex in Settings, Meetings." };
  }
  if (status.exists) return { tone: "bad", text: "The file is there but not usable. " + (status.problem ?? "") };
  return { tone: "warn", text: "No file named " + SDK_FILE_NAME + " in the folder yet." };
}
