// Commands of the menu bar item and the global shortcut. The mock in ../mock/shell.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { TrayInfo } from "../trayModel";

export const shellApi = {
  /** Updates the menu bar item. */
  updateTray: (info: TrayInfo) => invoke<void>("update_tray", { info }),
  /** Sets the system wide shortcut as a Tauri accelerator. An empty text turns it off. Rejects when macOS refuses it. */
  setGlobalHotkey: (accelerator: string) => invoke<void>("set_global_hotkey", { accelerator }),
};

export type ShellApi = typeof shellApi;
