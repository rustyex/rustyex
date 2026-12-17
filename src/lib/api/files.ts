// Commands of the files area. The mock in ../mock/files.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { FileHit, FileInfo } from "../types";

export const filesApi = {
  /** Files of a space from the files table, newest first. A name can be empty until the worker looks it up. */
  roomFiles: (roomId: string) => invoke<FileHit[]>("room_files", { roomId }),
  // Files
  fileInfo: (url: string) => invoke<FileInfo>("file_info", { url }),
  /** Downloads an image with the token and returns a data: URL for inline preview. Rejects for files over 8 MB. */
  filePreview: (url: string) => invoke<string>("file_preview", { url }),
  /** Downloads into the Downloads folder and returns the saved path. */
  downloadFile: (url: string) => invoke<string>("download_file", { url }),
  /** Opens a local path or a https URL with the default app. */
  openExternal: (target: string) => invoke<void>("open_external", { target }),
};

export type FilesApi = typeof filesApi;
