// The welcome sheet after the first login. It shows once. Settings, General can show it again.
// The state lives in local storage, so it stays when the app restarts.

/** Key in local storage. The value is "pending" or "seen". */
export const WELCOME_KEY = "rustyex.welcome";

export type WelcomeState = "pending" | "seen" | null;

type Store = Pick<Storage, "getItem" | "setItem">;

/** Reads the state. A broken or missing store reads as null. */
export function readWelcome(store: Store | null): WelcomeState {
  try {
    const v = store?.getItem(WELCOME_KEY);
    return v === "pending" || v === "seen" ? v : null;
  } catch {
    return null;
  }
}

function writeWelcome(store: Store | null, state: "pending" | "seen") {
  try { store?.setItem(WELCOME_KEY, state); } catch { /* ignore */ }
}

/**
 * Decides when the app is ready whether the sheet opens.
 * fromLogin is true when the user just passed the login screen.
 * forced is true for the demo flag welcome=1, which acts like a first login.
 * A sheet that the user has closed never opens by itself again.
 * A pending sheet opens again, for example after the app quit before the user closed it.
 */
export function welcomeOnReady(store: Store | null, fromLogin: boolean, forced = false): boolean {
  const state = readWelcome(store);
  if (state === "seen") return false;
  if (fromLogin || forced) {
    writeWelcome(store, "pending");
    return true;
  }
  return state === "pending";
}

/** Records that the user closed the sheet. */
export function markWelcomeSeen(store: Store | null) {
  writeWelcome(store, "seen");
}

/** True when the URL asks the demo to act like a first login. */
export function welcomeFlag(search: string): boolean {
  const v = new URLSearchParams(search).get("welcome");
  return v !== null && v !== "0";
}
