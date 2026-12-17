/** Rules for the glass look. The CSS lives in src/styles/theme.css. */

/** Transparency is reduced when the user setting or the system setting says so. */
export function transparencyReduced(setting: boolean | undefined, system: boolean): boolean {
  return setting === true || system;
}

/** The window material needs transparency. It stays off while transparency is reduced. */
export function materialWanted(vibrancySetting: boolean | undefined, reduced: boolean): boolean {
  return vibrancySetting === true && !reduced;
}
