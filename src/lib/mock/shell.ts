// Mock of the shell commands for demo mode. Same shape as ../api/shell.ts.
// A browser has no menu bar item and no global shortcut. The mock keeps the last values for tests.
import type { ShellApi } from "../api/shell";
import type { TrayInfo } from "../trayModel";

export const shellState: { tray: TrayInfo | null; hotkey: string } = { tray: null, hotkey: "" };

export const shellMock: ShellApi = {
  updateTray: async (info) => { shellState.tray = { ...info }; },
  setGlobalHotkey: async (accelerator) => { shellState.hotkey = accelerator.trim(); },
};
