// Commands of the export area. The mock in ../mock/export.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { MessageView } from "../types";

export const exportApi = {
  /** Every cached message of a space, replies included, oldest first. Reads the local cache only. */
  exportMessages: (roomId: string) => invoke<MessageView[]>("export_messages", { roomId }),
  /** Opens the save dialog and writes the text. Returns the saved path, or null when the user cancels. */
  saveTextFile: (suggestedName: string, content: string) => invoke<string | null>("save_text_file", { suggestedName, content }),
};

export type ExportApi = typeof exportApi;
