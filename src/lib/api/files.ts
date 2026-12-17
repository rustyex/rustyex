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
  /** Bytes of a file for the viewer. Rust downloads it once into the cache. Rejects files over `limit` bytes. */
  fileRead: (url: string, limit?: number) => invoke<ArrayBuffer>("file_read", { url, limit }),
  /** Opens the cached copy of a file in its default app. */
  fileOpen: (url: string) => invoke<void>("file_open", { url }),
  /** Shows the cached copy of a file in the macOS Quick Look panel. */
  fileQuickLook: (url: string) => invoke<void>("file_quick_look", { url }),
  /** Puts the cached copy of a file on the clipboard. */
  fileCopy: (url: string) => invoke<void>("file_copy", { url }),
  /** Opens a local path or a https URL with the default app. */
  openExternal: (target: string) => invoke<void>("open_external", { target }),
};

export type FilesApi = typeof filesApi;
