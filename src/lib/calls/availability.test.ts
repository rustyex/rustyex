import { describe, expect, it } from "vitest";
import { SDK_BUNDLED, callBackendKind, sdkAvailable } from "./availability";
import { sdkFile } from "./sdkState.svelte";
import { restartNeeded } from "./sdkFile";
import type { SdkFileStatus } from "../api/sdk";

const file = (over: Partial<SdkFileStatus> = {}): SdkFileStatus => ({
  dir: "/d", path: "/d/webex-sdk.js", exists: true, size: 5_000_000, sha256: "aa", version: "3.13.1", valid: true, problem: null, tested: true, ...over,
});

describe("callBackendKind", () => {
  it("uses the mock backend outside Tauri", () => {
    expect(callBackendKind(true)).toBe("mock");
    expect(callBackendKind(false)).toBe("mock");
  });
  it("has a flag for the build switch", () => {
    expect(typeof SDK_BUNDLED).toBe("boolean");
  });
});

describe("sdkAvailable", () => {
  it("follows the status of the SDK file in a default build", () => {
    if (SDK_BUNDLED) return;
    sdkFile.status = null;
    expect(sdkAvailable()).toBe(false);
    sdkFile.status = file({ valid: false, problem: "Too small." });
    expect(sdkAvailable()).toBe(false);
    sdkFile.status = file();
    expect(sdkAvailable()).toBe(true);
    sdkFile.status = null;
  });
});

describe("restartNeeded", () => {
  it("asks for a restart when the file changed after the load", () => {
    expect(restartNeeded(file({ sha256: "bb" }), "aa")).toBe(true);
    expect(restartNeeded(null, "aa")).toBe(true);
  });
  it("needs no restart before a load or with the same file", () => {
    expect(restartNeeded(file(), null)).toBe(false);
    expect(restartNeeded(file(), "aa")).toBe(false);
  });
});
