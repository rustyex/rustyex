// Mock of the settings commands for demo mode. Same shape as ../api/settings.ts.
import type { SettingsApi } from "../api/settings";
import { state } from "./core";

export const settingsMock: SettingsApi = {
  getSettings: async () => ({ ...state.settings }),
  saveSettings: async (s) => { state.settings = { ...s }; },
};
