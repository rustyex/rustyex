// State of Webex Calling (S20). The Calling item shows only when a backend is available.
import { isTauri } from "../api";
import type { ActiveCall, CallHistoryEntry, CallingBackend, PersonLicenseInfo } from "./model";
import { hasCallingLicense } from "./model";
import { isDialable, normalizeNumber } from "./tel";

export const calling = $state({
  /** True after a backend started. The rail item shows only then. */
  available: false,
  checked: false,
  history: [] as CallHistoryEntry[],
  active: null as ActiveCall | null,
  error: "",
  /** Number in the dial field. Profile links fill it. */
  dialField: "",
});

let backend: CallingBackend | null = null;

export const callingAvailable = () => calling.available;

/**
 * Demo flag. ?demo&calling shows the feature with a mock backend.
 * ?demo&calling=off shows how it looks without a license.
 */
function demoFlag(): string | null {
  if (isTauri || typeof location === "undefined") return null;
  return new URLSearchParams(location.search).get("calling");
}

/**
 * Detects the license and starts the backend. Returns true when the Calling item must show.
 * The caller passes the person record of the user. It does not log the record.
 */
export async function initCalling(me?: PersonLicenseInfo | null): Promise<boolean> {
  stopCalling();
  const demo = demoFlag();
  try {
    if (demo !== null && demo !== "off") {
      const { MockCallingBackend } = await import("./mock");
      backend = new MockCallingBackend();
    } else if (demo === null && hasCallingLicense(me)) {
      const { createSdkBackend } = await import("./sdk");
      backend = await createSdkBackend();
    }
    if (backend) {
      await backend.start({
        onCall: (c) => { calling.active = c; },
        onHistory: (h) => { calling.history = h; },
        onError: (m) => { calling.error = m; },
      });
      calling.history = await backend.history();
    }
  } catch {
    backend = null;
  }
  calling.available = backend !== null;
  calling.checked = true;
  return calling.available;
}

export function stopCalling() {
  backend?.dispose();
  backend = null;
  calling.available = false;
  calling.active = null;
  calling.history = [];
}

/** Puts a number into the dial field. A profile link calls this. */
export function prepareDial(number: string) { calling.dialField = normalizeNumber(number); }

async function run(fn: (b: CallingBackend) => Promise<void>) {
  if (!backend) return;
  calling.error = "";
  try { await fn(backend); } catch (e) { calling.error = e instanceof Error ? e.message : "The call failed."; }
}

export async function dialNumber(raw: string) {
  const n = normalizeNumber(raw);
  if (!isDialable(n)) { calling.error = "Enter a valid number."; return; }
  if (calling.active) {
    // A call is active. Hold it first, then the user starts the second one.
    await run((b) => b.hold(true));
    calling.error = "Call put on hold. End it or resume it first.";
    return;
  }
  await run((b) => b.dial(n));
}
export const answerCall = () => run((b) => b.answer());
export const hangUp = () => run((b) => b.hangup());
export const holdCall = (on: boolean) => run((b) => b.hold(on));
export const muteCall = (on: boolean) => run((b) => b.mute(on));
export const sendDigit = (d: string) => run((b) => b.sendDtmf(d));
