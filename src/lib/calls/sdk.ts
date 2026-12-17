// Entry of the bundled build (RUSTYEX_SDK=bundled). This is the only file that imports the "webex" package.
// The package license is Cisco's General Terms. It is not open source.
// Load this file only with import() so the SDK stays in its own chunk.
// The full entry includes the meetings code. Calls and the bridge share one instance (T1.0).
// @ts-ignore The webex package has no type declarations for this entry point.
import Webex from "webex";
import LocalStorageAdapter from "@webex/storage-adapter-local-storage";
import { configureSdk } from "./sdkCore";

configureSdk({
  load: async () => Webex,
  deviceAdapter: () => {
    const Adapter: any = (LocalStorageAdapter as any)?.default ?? LocalStorageAdapter;
    return new Adapter("webex");
  },
});

export * from "./sdkCore";
