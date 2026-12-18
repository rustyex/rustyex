// Turns errors from the browser and the SDK into readable messages.
import { invoke } from "@tauri-apps/api/core";
import type { CallError } from "./model";
import { privacySettings } from "../platform";
import { t } from "../i18n.svelte";

export type ErrorPhase = "init" | "media" | "join" | "share";

function scrub(text: string): string {
  return text.replace(/Bearer\s+\S+/gi, "Bearer ***").replace(/[A-Za-z0-9_-]{40,}/g, "***").slice(0, 400);
}

/** Sends the raw error and the media capabilities of the webview to the app log. */
function logDiagnostics(phase: ErrorPhase, detail: string): void {
  if (!(window as any).__TAURI_INTERNALS__) return;
  const nav = navigator as any;
  const info = {
    phase,
    detail,
    secure: window.isSecureContext,
    origin: location.origin,
    mediaDevices: !!nav.mediaDevices,
    getUserMedia: typeof nav.mediaDevices?.getUserMedia,
    getDisplayMedia: typeof nav.mediaDevices?.getDisplayMedia,
    rtc: typeof (window as any).RTCPeerConnection,
    ua: navigator.userAgent,
  };
  invoke("ui_log", { msg: JSON.stringify(info) }).catch(() => {});
}

export function toCallError(e: unknown, phase: ErrorPhase): CallError {
  const obj = (e && typeof e === "object" ? e : {}) as { name?: string; message?: string; code?: unknown };
  const name = String(obj.name ?? "");
  const msg = typeof e === "string" ? e : String(obj.message ?? "");
  const detail = scrub([name, msg].filter(Boolean).join(": "));
  logDiagnostics(phase, detail);

  if (phase === "share" && /NotAllowed|Security|Abort|NotSupported|not a function|undefined/i.test(name + " " + msg)) {
    return {
      code: "share-unavailable",
      message: t("callx.err.shareUnavailable"),
      detail,
    };
  }
  if (/NotAllowedError|PermissionDenied|SecurityError/i.test(name)) {
    return {
      code: "denied",
      message: t("callx.err.denied", { where: privacySettings() }),
      detail,
    };
  }
  if (/NotFoundError|DevicesNotFound|OverconstrainedError/i.test(name)) {
    return { code: "no-device", message: t("callx.err.noDevice"), detail };
  }
  if (/NotReadableError|TrackStartError|AbortError/i.test(name)) {
    return { code: "device-busy", message: t("callx.err.deviceBusy"), detail };
  }
  if (/mediaDevices|getUserMedia/i.test(msg) && /undefined|not a function|not available|not supported/i.test(msg)) {
    return {
      code: "no-media-api",
      message: t("callx.err.noMediaApi"),
      detail,
    };
  }
  if (String(obj.code) === "30105" || /SpaceIDDeprecated/i.test(name + msg)) {
    return { code: "join", message: t("callx.err.noAddress"), detail };
  }
  if (/unsupported browser|browser.*(not|un)support|(not|un)support.*browser|RTCPeerConnection|user.?agent/i.test(msg)) {
    return {
      code: "unsupported",
      message: t("callx.err.unsupported"),
      detail,
    };
  }
  if (/\b401\b|Unauthorized/i.test(name + " " + msg)) {
    return { code: "init", message: t("callx.err.unauthorized"), detail: "401 Unauthorized" };
  }
  if (phase === "init") {
    return { code: "init", message: t("callx.err.init"), detail };
  }
  if (phase === "join") {
    return { code: "join", message: t("callx.err.join", { detail: scrub(msg) || t("callx.err.tryAgain") }), detail };
  }
  return { code: "other", message: scrub(msg) || t("callx.err.generic"), detail };
}
