// Tells whether this run can use the Webex SDK. Two ways give it.
// The build switch RUSTYEX_SDK=bundled puts the SDK into the app.
// The default build has no SDK code. It loads the file that the user installed. See docs/SDK.md.
import { isTauri } from "../api/tauri";
import { sdkFile } from "./sdkState.svelte";

declare const __RUSTYEX_SDK__: boolean;

/** True when the build includes the Webex SDK. */
export const SDK_BUNDLED: boolean = typeof __RUSTYEX_SDK__ !== "undefined" && __RUSTYEX_SDK__;

/** True when the SDK can load: bundled, or an installed file that passed the check. */
export const sdkAvailable = (): boolean => SDK_BUNDLED || sdkFile.status?.valid === true;

/** True when in-app calls can run. Demo mode always can, because it uses the mock backend. */
export const inAppCallsAvailable = (): boolean => !isTauri || sdkAvailable();

/** Where the instructions to get the SDK live. */
export const SDK_DOCS_URL = "https://github.com/rustyex/rustyex/blob/main/docs/SDK.md";

export type CallBackendKind = "mock" | "sdk" | "external";

/** The backend that handles call actions. External opens the meeting in the Webex app. */
export function callBackendKind(inAppSetting: boolean, available: boolean = sdkAvailable()): CallBackendKind {
  if (!isTauri) return "mock";
  return available && inAppSetting ? "sdk" : "external";
}
