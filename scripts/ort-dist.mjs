// Pure helpers for stage-directml.mjs. Vitest loads this file, so it imports node:path only.
import { isAbsolute, join } from "node:path";

export const DEFAULT_TARGET = "x86_64-pc-windows-msvc";

/** The hash of the archive for a target in the dist.txt table of ort-sys. Null when no row matches. */
export function distHash(table, target, featureSet = "none") {
  for (const line of table.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const cols = line.trim().split("\t");
    if (cols[0] === featureSet && cols[1] === target && cols[3]) return cols[3];
  }
  return null;
}

/** The ort cache folder of the build host. It follows internal/dirs.rs of ort-sys 2.0.0-rc.12. */
export function ortCacheDir(platform, env, home) {
  if (env.ORT_CACHE_DIR) return env.ORT_CACHE_DIR;
  if (platform === "win32") return env.LOCALAPPDATA ? join(env.LOCALAPPDATA, "ort.pyke.io") : null;
  if (platform === "darwin") return join(home, "Library", "Caches", "ort.pyke.io");
  // ort-sys uses XDG_CACHE_HOME as it is, without its own subfolder.
  if (env.XDG_CACHE_HOME && isAbsolute(env.XDG_CACHE_HOME)) return env.XDG_CACHE_HOME;
  return join(home, ".cache", "ort.pyke.io");
}

/** The DLL names in a folder listing. DirectML.dll must be one of them. */
export function pickDlls(names) {
  return names.filter((n) => n.toLowerCase().endsWith(".dll")).sort();
}
