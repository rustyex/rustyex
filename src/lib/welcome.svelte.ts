// Open state of the welcome sheet. App.svelte opens it after the first login. Settings, General opens it again.
import { markWelcomeSeen } from "./welcome";

export const welcomeSheet = $state<{ open: boolean }>({ open: false });

const store = (): Storage | null => {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
};

/** Opens the sheet. The caller closes other dialogs first. */
export function openWelcome() {
  welcomeSheet.open = true;
}

/** Closes the sheet and records that the user has seen it. */
export function closeWelcome() {
  welcomeSheet.open = false;
  markWelcomeSeen(store());
}

export { store as welcomeStore };
