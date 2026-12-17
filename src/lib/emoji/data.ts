// Loads the emoji data on first use. The JSON is its own chunk, so the app start does not pay for it.
import { buildGroups, type Emoji, type RawData } from "./model";

let cache: Promise<Emoji[][]> | null = null;

export function loadEmoji(): Promise<Emoji[][]> {
  cache ??= import("./emoji.json").then((m) => buildGroups(m.default as RawData));
  return cache;
}

/** Starts the load when the browser is idle, so the picker opens at once. */
export function preloadEmoji() {
  const run = () => void loadEmoji();
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run); else setTimeout(run, 500);
}
