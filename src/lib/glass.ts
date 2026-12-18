/** Rules for the glass look. The CSS lives in src/styles/theme.css. */
import { OS, type Os } from "./platform";

/** Transparency is reduced when the user setting or the system setting says so. */
export function transparencyReduced(setting: boolean | undefined, system: boolean): boolean {
  return setting === true || system;
}

/** The window material needs transparency. It stays off while transparency is reduced.
 *  Only macOS has the material. Linux and Windows have an opaque window, so the page must stay opaque. */
export function materialWanted(vibrancySetting: boolean | undefined, reduced: boolean, os: Os = OS): boolean {
  return os === "macos" && vibrancySetting === true && !reduced;
}
