// Mock of the SDK file commands for demo mode. Same shape as ../api/sdk.ts.
// The demo starts with a valid file so that the Settings text and the buttons show.
// ?demo&sdk=missing starts without a file, for the install helper.
import type { SdkApi, SdkFileStatus } from "../api/sdk";
import { appDataPath } from "../platform";

const DIR = appDataPath(["sdk"]);
const FILE = appDataPath(["sdk", "webex-sdk.js"]);

const missing = (): SdkFileStatus => ({ dir: DIR, path: FILE, exists: false, size: null, sha256: null, version: null, valid: false, problem: null, tested: false });
const present = (): SdkFileStatus => ({ ...missing(), exists: true, size: 4_823_552, sha256: "0".repeat(64), version: "3.13.1", valid: true, tested: true });

let installed = typeof location === "undefined" || new URLSearchParams(location.search).get("sdk") !== "missing";

/** How often the demo opened the SDK folder. A browser cannot open Finder. */
export const sdkMockState = { opened: 0 };

export const sdkMock: SdkApi = {
  sdkFileStatus: async () => (installed ? present() : missing()),
  sdkRemove: async () => { installed = false; return missing(); },
  sdkOpenFolder: async () => { sdkMockState.opened++; },
};
