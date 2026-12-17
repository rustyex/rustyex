// Which settings tab is open. The value lives for the session only.
export type SettingsTab = "general" | "appearance" | "notifications" | "av" | "meetings" | "messaging" | "integrations" | "advanced";

export const settingsNav = $state<{ tab: SettingsTab }>({ tab: "general" });

/** Open the settings dialog. Pass a tab to select it first. */
export function openSettings(app: { dialog: unknown }, tab?: SettingsTab) {
  if (tab) settingsNav.tab = tab;
  app.dialog = "settings";
}
