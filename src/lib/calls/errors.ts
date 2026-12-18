// Turns errors from the browser and the SDK into readable messages.
import { invoke } from "@tauri-apps/api/core";
import type { CallError } from "./model";
import { privacySettings } from "../platform";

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
      message: "Screen sharing is not available in this window. You can share your screen in the browser instead.",
      detail,
    };
  }
  if (/NotAllowedError|PermissionDenied|SecurityError/i.test(name)) {
    return {
      code: "denied",
      message: "rustyex has no access to the camera or microphone. Allow access in " + privacySettings() + ", then try again.",
      detail,
    };
  }
  if (/NotFoundError|DevicesNotFound|OverconstrainedError/i.test(name)) {
    return { code: "no-device", message: "No camera or microphone was found. Connect one and try again.", detail };
  }
  if (/NotReadableError|TrackStartError|AbortError/i.test(name)) {
    return { code: "device-busy", message: "The camera or microphone is in use by another app.", detail };
  }
  if (/mediaDevices|getUserMedia/i.test(msg) && /undefined|not a function|not available|not supported/i.test(msg)) {
    return {
      code: "no-media-api",
      message: "This window cannot use the camera or microphone. Open the meeting in the browser instead.",
      detail,
    };
  }
  if (String(obj.code) === "30105" || /SpaceIDDeprecated/i.test(name + msg)) {
    return { code: "join", message: "This space has no meeting address that rustyex can join.", detail };
  }
  if (/unsupported browser|browser.*(not|un)support|(not|un)support.*browser|RTCPeerConnection|user.?agent/i.test(msg)) {
    return {
      code: "unsupported",
      message: "The call engine does not support this window. Open the meeting in the browser instead.",
      detail,
    };
  }
  if (/\b401\b|Unauthorized/i.test(name + " " + msg)) {
    return { code: "init", message: "Webex rejected the access token. Log out and log in with a new token.", detail: "401 Unauthorized" };
  }
  if (phase === "init") {
    return { code: "init", message: "Could not start the call service. Check your connection and try again.", detail };
  }
  if (phase === "join") {
    return { code: "join", message: "Could not join the call. " + (scrub(msg) || "Try again."), detail };
  }
  return { code: "other", message: scrub(msg) || "Something went wrong with the call.", detail };
}
