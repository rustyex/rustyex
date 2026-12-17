// Commands of the settings area. The mock in ../mock/settings.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "../types";

export const settingsApi = {
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
};

export type SettingsApi = typeof settingsApi;
