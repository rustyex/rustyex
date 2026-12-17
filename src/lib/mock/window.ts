// Mock of the window commands for demo mode. Same shape as ../api/window.ts.
// A browser has no login item and no window material. The mock keeps the values.
import type { WindowApi } from "../api/window";

export const windowState = { autostart: false, vibrancy: false };

export const windowMock: WindowApi = {
  autostartStatus: async () => windowState.autostart,
  setAutostart: async (enabled) => { windowState.autostart = enabled; return windowState.autostart; },
  setWindowVibrancy: async (enabled) => { windowState.vibrancy = enabled; },
};
