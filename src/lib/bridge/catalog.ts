// The conversation service url comes from the service catalog of the SDK. The catalog loads after login.
// A call that reads the url too early gets undefined. These helpers wait for the catalog first.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Any = any;
const WAIT_SECONDS = 20;

/** Waits until the service catalog is loaded. Never throws. An SDK without the call returns at once. */
export async function waitForCatalog(sdk: Any): Promise<void> {
  try { await sdk?.internal?.services?.waitForCatalog?.("postauth", WAIT_SECONDS); } catch { /* the call that follows fails with its own error */ }
}

/** The url of the conversation service, or null. Waits for the catalog first. */
export async function conversationServiceUrl(sdk: Any): Promise<string | null> {
  await waitForCatalog(sdk);
  try {
    const url = await sdk?.internal?.services?.get("conversation");
    return typeof url === "string" && url ? url : null;
  } catch {
    return null;
  }
}
