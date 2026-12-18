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
  /** Version from the banner of the file, for example "3.13.1". */
  version: string | null;
  /** True when the file passed the check and the app may load it. */
  valid: boolean;
  /** Why the file failed the check. Null when the file is valid or missing. */
  problem: string | null;
  /** True when the version is the one that rustyex was tested with. */
  tested: boolean;
}

export const sdkApi = {
  sdkFileStatus: () => invoke<SdkFileStatus>("sdk_file_status"),
  sdkRemove: () => invoke<SdkFileStatus>("sdk_remove"),
  /** Creates the SDK folder when it is missing and opens it in Finder or the file manager. */
  sdkOpenFolder: () => invoke<void>("sdk_open_folder"),
};

export type SdkApi = typeof sdkApi;
