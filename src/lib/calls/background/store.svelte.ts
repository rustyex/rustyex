// The chosen video background. The setting lives in the app settings as videoBackground.
// The uploaded image lives in localStorage because it is too large for the settings file.
import { app, notify, updateSettings } from "../../state.svelte";
import { BUILTIN_URLS } from "./backgrounds";
import { formatBackground, parseBackground, resolveLook, type BackgroundChoice, type BackgroundLook } from "./choice";

const CUSTOM_KEY = "rustyex.background.custom";
/** Size of the stored custom image. Larger than the camera picture, small enough for localStorage. */
const CUSTOM_W = 960;
const CUSTOM_H = 540;

function readCustom(): string | null {
  try { return localStorage.getItem(CUSTOM_KEY); } catch { return null; }
}

/** The uploaded image as a data URL, or null. */
export const customBackground: { url: string | null } = $state({ url: typeof window === "undefined" ? null : readCustom() });

const subs = new Set<() => void>();

/** Runs fn after each change of the background. Returns a function that stops it. */
export function onBackgroundChange(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

function changed() {
  for (const fn of [...subs]) {
    try { fn(); } catch { /* one listener must not stop the others */ }
  }
}

export function currentBackground(): BackgroundChoice {
  return parseBackground(app.settings.videoBackground);
}

/** What the SDK effect draws, or null for no effect. */
export function currentLook(): BackgroundLook | null {
  return resolveLook(currentBackground(), BUILTIN_URLS, customBackground.url);
}

/** Saves the choice as the default and applies it to the running camera. */
export async function chooseBackground(c: BackgroundChoice): Promise<void> {
  const saving = updateSettings({ videoBackground: formatBackground(c) });
  changed();
  await saving;
}

/** Scales an image file down, stores it and selects it. */
export async function uploadBackground(file: File): Promise<void> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = CUSTOM_W;
    c.height = CUSTOM_H;
    const g = c.getContext("2d");
    if (!g) throw new Error("No 2D canvas");
    const scale = Math.max(CUSTOM_W / img.naturalWidth, CUSTOM_H / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    g.drawImage(img, (CUSTOM_W - w) / 2, (CUSTOM_H - h) / 2, w, h);
    const url = c.toDataURL("image/jpeg", 0.85);
    localStorage.setItem(CUSTOM_KEY, url);
    customBackground.url = url;
    await chooseBackground({ kind: "custom" });
  } catch {
    notify("rustyex could not use this image. Try a JPEG or PNG file.");
  } finally {
    URL.revokeObjectURL(src);
  }
}

let lastError = 0;

function tell(text: string, e?: unknown) {
  if (e) {
    console.warn("Video background failed.", e);
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("ui_log", { msg: "background: " + text + " " + String((e as Error)?.stack ?? e).slice(0, 500) }))
      .catch(() => {});
  }
  const now = Date.now();
  if (now - lastError < 60_000) return;
  lastError = now;
  notify(text);
}

/** The SDK effect failed. The camera then shows without it. Logs the error and tells the user once a minute. */
export function reportBackgroundMissing(e?: unknown) {
  tell("The background effect did not start. The camera shows without it.", e);
}
