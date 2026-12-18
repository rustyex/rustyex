// The operating system of the app. Shortcuts, key hints and the window chrome depend on it.
// The query flag ?platform=linux or ?platform=windows shows another layout in the demo.

export type Os = "macos" | "linux" | "windows";

/** Reads the system from a user agent. A query flag wins. Unknown agents count as macOS. */
export function detectOs(userAgent: string, search = ""): Os {
  const flag = /[?&]platform=(macos|linux|windows)\b/.exec(search)?.[1];
  if (flag) return flag as Os;
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Linux|X11|CrOS/i.test(userAgent) && !/Android/i.test(userAgent)) return "linux";
  return "macos";
}

const nav = (globalThis as { navigator?: { userAgent?: string } }).navigator;
const loc = (globalThis as { location?: { search?: string } }).location;

/** The system this window runs on. */
export const OS: Os = detectOs(nav?.userAgent ?? "", loc?.search ?? "");
export const isMac = OS === "macos";

/** The app identifier from tauri.conf.json. The data folder carries this name. */
export const APP_ID = "dev.rustyex.app";

/** A path in the app data folder as the user sees it. It matches app_data_dir of Tauri.
 *  macOS uses Application Support, Linux the XDG data folder and Windows the roaming AppData folder. */
export function appDataPath(parts: string[] = [], os: Os = OS): string {
  const root =
    os === "windows" ? "%APPDATA%\\" + APP_ID
    : os === "linux" ? "~/.local/share/" + APP_ID
    : "~/Library/Application Support/" + APP_ID;
  const sep = os === "windows" ? "\\" : "/";
  return [root, ...parts].join(sep);
}

/** The word for the device in UI text such as "Pins stay on this Mac". "computer" off macOS. */
export function deviceName(os: Os = OS): string {
  return os === "macos" ? "Mac" : "computer";
}

/** The app that shows files. "Reveal in Finder" on macOS, "Show in Explorer" on Windows. */
export function revealLabel(os: Os = OS): string {
  return os === "macos" ? "Reveal in Finder" : os === "windows" ? "Show in Explorer" : "Show in folder";
}

/** Where the user allows the microphone and the camera. */
export function privacySettings(os: Os = OS): string {
  return os === "macos" ? "System Settings under Privacy & Security"
    : os === "windows" ? "the Windows settings under Privacy & security"
    : "the privacy settings of the system";
}

/** The device word of this window. */
export const DEVICE = deviceName();

/** The name of the main modifier, "Cmd" on macOS and "Ctrl" elsewhere. */
export function modName(os: Os = OS): string {
  return os === "macos" ? "Cmd" : "Ctrl";
}

/** True when the main modifier is down. macOS takes Cmd or Ctrl as before. Linux and Windows
 *  take Ctrl only, because Meta is the Super or Windows key there. */
export function modDown(e: { metaKey: boolean; ctrlKey: boolean }, os: Os = OS): boolean {
  return os === "macos" ? e.metaKey || e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** Replaces the token Mod in a chord such as "Mod+Shift+F" with Cmd or Ctrl. */
export function keys(chord: string, os: Os = OS): string {
  return chord.replace(/\bMod\b/g, modName(os));
}
