// Actions on the optional SDK file. The default build learns about the file from the command sdk_file_status.
import { isTauri } from "../api/tauri";
import { sdkApi } from "../api/sdk";
import type { SdkApi, SdkFileStatus } from "../api/sdk";
import { sdkMock } from "../mock/sdk";
import { SDK_BUNDLED } from "./availability";
import { sdkFile } from "./sdkState.svelte";
import { loadedSdkSha } from "./sdkLoader";

/** The commands of the real app, or the mock in demo mode. */
const api: SdkApi = isTauri ? sdkApi : sdkMock;

/** Reads the file status again. Does nothing in a build that has the SDK inside. */
export async function refreshSdkFile(): Promise<void> {
  if (SDK_BUNDLED) return;
  sdkFile.checking = true;
  try {
    sdkFile.status = await api.sdkFileStatus();
    sdkFile.error = null;
  } catch (e) {
    sdkFile.error = e instanceof Error ? e.message : String(e);
  } finally {
    sdkFile.checking = false;
  }
}

/** Deletes the SDK file. The caller stops the calls first. */
export async function removeSdkFile(): Promise<void> {
  sdkFile.checking = true;
  try {
    sdkFile.status = await api.sdkRemove();
    sdkFile.error = null;
  } catch (e) {
    sdkFile.error = e instanceof Error ? e.message : String(e);
  } finally {
    sdkFile.checking = false;
  }
}

/** True when this run has loaded a file that differs from the one on disk now. A restart loads the new file. */
export function restartNeeded(status: SdkFileStatus | null, loadedSha: string | null = loadedSdkSha()): boolean {
  return !!loadedSha && status?.sha256 !== loadedSha;
}
