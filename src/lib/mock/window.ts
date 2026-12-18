// Mock of the window commands for demo mode. Same shape as ../api/window.ts.
// A browser has no login item, no window material, no second native window and no dock.
// The mock keeps the values and the calls for tests.
import type { WindowApi } from "../api/window";

export const windowState: {
  autostart: boolean;
  vibrancy: boolean;
  incomingOpen: boolean;
  attention: boolean;
  missed: { title: string; body: string; link: string | null }[];
} = { autostart: false, vibrancy: false, incomingOpen: false, attention: false, missed: [] };

export const windowMock: WindowApi = {
  autostartStatus: async () => windowState.autostart,
  setAutostart: async (enabled) => { windowState.autostart = enabled; return windowState.autostart; },
  setWindowVibrancy: async (enabled) => { windowState.vibrancy = enabled; },
  openIncomingWindow: async () => { windowState.incomingOpen = true; },
  closeIncomingWindow: async () => { windowState.incomingOpen = false; },
  setCallAttention: async (on) => { windowState.attention = on; },
  notifyMissedCall: async (title, body, link) => { windowState.missed.push({ title, body, link }); },
};
