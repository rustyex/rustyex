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

/** The npm tarball of the tested SDK version. */
export const SDK_TARBALL = "https://registry.npmjs.org/webex/-/webex-3.13.1.tgz";

/**
 * One command that downloads the SDK package from npm and writes webex-sdk.js into dir.
 * The user runs it. rustyex itself never downloads the SDK.
 * macOS and Linux get a shell command. Windows gets a PowerShell command with curl.exe and tar.exe.
 */
export function sdkInstallCommand(os: string, dir: string): string {
  if (os === "windows") {
    const d = "'" + dir.replace(/'/g, "''") + "'";
    return [
      `$d = ${d}`,
      "New-Item -ItemType Directory -Force $d | Out-Null",
      "Set-Location $d",
      `curl.exe -fsSL -o webex.tgz ${SDK_TARBALL}`,
      "tar.exe -xzf webex.tgz package/umd/webex.min.js",
      `Move-Item -Force package/umd/webex.min.js ${SDK_FILE_NAME}`,
      "Remove-Item -Recurse -Force webex.tgz, package",
    ].join("; ");
  }
  const q = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
  // A path that starts with ~ needs the home folder from the shell, because quotes stop the expansion.
  const d = dir.startsWith("~/") ? '"$HOME"' + q(dir.slice(1)) : q(dir);
  return `mkdir -p ${d} && cd ${d} && curl -fsSL ${SDK_TARBALL} | tar -xzO package/umd/webex.min.js > ${SDK_FILE_NAME}`;
}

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
