// State of the optional SDK file. Settings and the call gates read it.
import type { SdkFileStatus } from "../api/sdk";

export const sdkFile: { status: SdkFileStatus | null; checking: boolean; error: string | null } = $state({
  status: null,
  checking: false,
  error: null,
});
