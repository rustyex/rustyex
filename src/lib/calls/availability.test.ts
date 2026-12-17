import { describe, expect, it } from "vitest";
import { SDK_BUNDLED, callBackendKind } from "./availability";

describe("callBackendKind", () => {
  it("uses the mock backend outside Tauri", () => {
    expect(callBackendKind(true)).toBe("mock");
    expect(callBackendKind(false)).toBe("mock");
  });
  it("has a flag for the build switch", () => {
    expect(typeof SDK_BUNDLED).toBe("boolean");
  });
});
