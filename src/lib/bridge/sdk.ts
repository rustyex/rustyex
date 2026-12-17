// Gives the bridge the SDK instance that calls use. There is one instance, so the SDK registers once.
// The module loads calls/sdk.ts with import() to keep the SDK in its own chunk.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** Returns the shared SDK instance. Starts it when no call has started it yet. */
export async function getSdk(token: string): Promise<any> {
  const mod = await import("virtual:rustyex-sdk");
  return mod.ensureWebex(token);
}

/** Passes a refreshed access token to the SDK. Does nothing while the SDK is not loaded. */
export async function updateSdkToken(token: string): Promise<void> {
  const mod = await import("virtual:rustyex-sdk");
  mod.updateToken(token);
}
