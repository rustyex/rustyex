import { api, isTauri } from "../api";
import type { Settings } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { selectRoom } from "./rooms.svelte";
import { startReadBridge, stopReadBridge } from "./read.svelte";
import { startAvatars } from "./avatars.svelte";
import { detectSystemClock, timePref, type TimeFormat } from "../timefmt.svelte";
import { materialWanted, transparencyReduced } from "../glass";
import { t, type MessageKey } from "../i18n.svelte";

// ---------- settings ----------

/** Color themes. theme.css has one token block for each. */
export const PALETTES = ["copper", "soft", "midnight", "catppuccin", "neon", "aurora", "sunset", "graphite"];

export function applyTheme() {
  const root = document.documentElement;
  root.dataset.theme = ["light", "dark"].includes(app.settings.theme) ? app.settings.theme : "system";
  root.dataset.palette = PALETTES.includes(app.settings.palette) ? app.settings.palette : "copper";
  root.dataset.density = app.settings.density === "compact" ? "compact" : "comfortable";
  root.dataset.accent = app.settings.systemAccent ? "system" : "theme";
  const reduced = transparencyReduced(app.settings.reduceTransparency, systemReducesTransparency());
  root.dataset.transparency = reduced ? "reduced" : "full";
  void applyVibrancy(materialWanted(app.settings.windowVibrancy, reduced));
  const tf = app.settings.timeFormat;
  timePref.fmt = tf === "12h" || tf === "24h" ? (tf as TimeFormat) : "system";
  void detectSystemClock();
}

/** The system setting Reduce transparency. The page follows it while the app runs. */
function systemReducesTransparency(): boolean {
  if (typeof matchMedia === "undefined") return false;
  const q = matchMedia("(prefers-reduced-transparency: reduce)");
  if (!watchingTransparency) {
    watchingTransparency = true;
    q.addEventListener("change", () => applyTheme());
  }
  return q.matches;
}
let watchingTransparency = false;

let vibrancyApplied = false;

/** Asks the window for the translucent sidebar material. The page turns transparent only after the window agrees. */
async function applyVibrancy(on: boolean) {
  if (vibrancyApplied === on) return;
  vibrancyApplied = on;
  const root = document.documentElement;
  try {
    await api.setWindowVibrancy(on);
    root.dataset.vibrancy = on ? "on" : "off";
    // A browser has no window material. The demo shows a backdrop instead.
    if (!isTauri) root.dataset.vibrancyPreview = "";
  } catch (e) {
    vibrancyApplied = false;
    root.dataset.vibrancy = "off";
    notify(errText(e));
  }
}

/** Apply settings at once and save them in the background. */
export async function updateSettings(patch: Partial<Settings>) {
  const repliesChanged = patch.showThreadReplies !== undefined && patch.showThreadReplies !== app.settings.showThreadReplies;
  const bridgeChanged = patch.bridge !== undefined && patch.bridge !== app.settings.bridge;
  app.settings = { ...app.settings, ...patch };
  applyTheme();
  if (bridgeChanged) { if (app.settings.bridge) { void startReadBridge(); void startAvatars(); } else stopReadBridge(); }
  if (repliesChanged) {
    app.messages = {};
    app.noMore = {};
    if (app.selectedId) void selectRoom(app.selectedId);
  }
  try { await api.saveSettings($state.snapshot(app.settings)); } catch (e) { notify(errText(e)); }
}

export function toggleTheme() {
  const order = ["light", "dark", "system"];
  const next = order[(order.indexOf(app.settings.theme) + 1) % order.length];
  void updateSettings({ theme: next });
  notify(t("notify.theme", { theme: t(("theme.word." + next) as MessageKey) }));
}

export function toggleDensity() {
  void updateSettings({ density: app.settings.density === "compact" ? "comfortable" : "compact" });
}

export function toggleSendOnEnter() {
  void updateSettings({ sendOnEnter: !app.settings.sendOnEnter });
}
