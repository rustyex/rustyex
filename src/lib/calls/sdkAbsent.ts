// Stands in for sdk.ts in builds without the Webex SDK. The build maps "virtual:rustyex-sdk" to this file.
// Every function fails with SdkMissingError. Callers already handle SDK failures.
import type * as Real from "./sdk";

export class SdkMissingError extends Error {
  constructor() {
    super("The Webex SDK is not installed. See docs/SDK.md.");
    this.name = "SdkMissingError";
  }
}

const missing = (): never => { throw new SdkMissingError(); };

export const updateToken: typeof Real.updateToken = () => {};
export const currentWebex: typeof Real.currentWebex = () => null;
export const ensureWebex: typeof Real.ensureWebex = async () => missing();
export const openPreviewCamera: typeof Real.openPreviewCamera = async () => missing();
export const createBackend: typeof Real.createBackend = async () => missing();
