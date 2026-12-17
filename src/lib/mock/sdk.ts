// Mock of the SDK file command for demo mode. Same shape as ../api/sdk.ts.
import type { SdkApi } from "../api/sdk";

export const sdkMock: SdkApi = {
  sdkFileStatus: async () => ({ dir: "~/Library/Application Support/rustyex/sdk", path: "~/Library/Application Support/rustyex/sdk/webex-sdk.js", exists: false, size: null, sha256: null }),
};
