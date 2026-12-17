// The chosen video background. The setting lives in the app settings as videoBackground.
// The uploaded image lives in localStorage because it is too large for the settings file.
import { app, notify, updateSettings } from "../../state.svelte";
import { BUILTIN_URLS } from "./backgrounds";
import { formatBackground, parseBackground, resolveLook, type BackgroundChoice, type BackgroundLook } from "./choice";
import { createPipeline, type Pipeline } from "./pipeline";

const CUSTOM_KEY = "rustex.background.custom";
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

/** What the pipeline draws, or null for no effect. */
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
    notify("rustex could not use this image. Try a JPEG or PNG file.");
  } finally {
    URL.revokeObjectURL(src);
  }
}

let lastError = 0;

function tell(text: string, e?: unknown) {
  if (e) console.warn("Video background failed.", e);
  const now = Date.now();
  if (now - lastError < 60_000) return;
  lastError = now;
  notify(text);
}

/** The segmenter failed. The pipeline then blurs the whole picture. Tells the user once a minute. */
export function reportBackgroundError(e?: unknown) {
  tell("The background effect did not start. Others see a blurred picture.", e);
}

/** The effect could not attach to the camera. The camera then goes out without it. */
export function reportBackgroundMissing(e?: unknown) {
  tell("The background effect did not start. Others see your camera without it.", e);
}

/**
 * Shows a camera stream with the current background and follows later changes.
 * show receives the stream to display. The returned function stops the effect.
 * It does not stop the raw stream.
 */
export function followBackground(raw: MediaStream, show: (s: MediaStream) => void): () => void {
  const track = raw.getVideoTracks()[0];
  let pipe: Pipeline | null = null;
  const apply = () => {
    const look = currentLook();
    if (!track || !look) {
      pipe?.dispose();
      pipe = null;
      show(raw);
      return;
    }
    if (pipe) { pipe.setLook(look); return; }
    try {
      pipe = createPipeline(track, look, reportBackgroundError);
    } catch (e) {
      reportBackgroundMissing(e);
      show(raw);
      return;
    }
    show(new MediaStream([pipe.track]));
  };
  apply();
  const off = onBackgroundChange(apply);
  return () => { off(); pipe?.dispose(); pipe = null; };
}
