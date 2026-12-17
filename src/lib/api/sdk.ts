// Command of the optional Webex SDK file. The mock in ../mock/sdk.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export interface SdkFileStatus {
  /** Folder where the user puts the SDK file. */
  dir: string;
  path: string;
  exists: boolean;
  size: number | null;
  /** Lowercase hex SHA-256 of the file. Null when the file is missing. */
  sha256: string | null;
}

export const sdkApi = {
  sdkFileStatus: () => invoke<SdkFileStatus>("sdk_file_status"),
};

export type SdkApi = typeof sdkApi;
