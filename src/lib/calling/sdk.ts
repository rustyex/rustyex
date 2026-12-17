// Adapter for the calling package of the Webex JS SDK (S20).
// The package @webex/calling is not a dependency yet. Later tasks do not add packages.
// Until the lead adds it, this returns null and the Calling item stays hidden.
import type { CallingBackend } from "./model";

export async function createSdkBackend(): Promise<CallingBackend | null> {
  return null;
}
