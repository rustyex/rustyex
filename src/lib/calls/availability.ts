// Tells whether this build has the Webex SDK. The build switch RUSTYEX_SDK=bundled sets it.
// Without the switch, the build has no SDK code and calls open in the Webex app.
import { isTauri } from "../api/tauri";

declare const __RUSTYEX_SDK__: boolean;

/** True when the build includes the Webex SDK. */
export const SDK_BUNDLED: boolean = typeof __RUSTYEX_SDK__ !== "undefined" && __RUSTYEX_SDK__;

/** True when in-app calls can run. Demo mode always can, because it uses the mock backend. */
export const inAppCallsAvailable = (): boolean => !isTauri || SDK_BUNDLED;

/** Where the instructions to get the SDK live. */
export const SDK_DOCS_URL = "https://github.com/rustyex/rustyex/blob/main/docs/SDK.md";

export type CallBackendKind = "mock" | "sdk" | "external";

/** The backend that handles call actions. External opens the meeting in the Webex app. */
export function callBackendKind(inAppSetting: boolean): CallBackendKind {
  if (!isTauri) return "mock";
  return SDK_BUNDLED && inAppSetting ? "sdk" : "external";
}
