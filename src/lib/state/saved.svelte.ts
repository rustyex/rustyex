// State of flags, reminders and read later items (S10).
// Reminders stay on this computer. Flags sync with Webex through the bridge when it is on.
import { api, isTauri } from "../api";
import { t } from "../i18n.svelte";
import { getSdk } from "../bridge/sdk";
import { createFlag, deleteFlag, listFlags } from "../bridge/flags";
import { reportFail } from "../bridge/status";
import type { SavedItem, SavedKind } from "../types";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { jumpToMessage } from "./rooms.svelte";

/** Webex limits flags. The figure is unconfirmed. rustyex warns at this count. */
export const FLAG_WARN_AT = 190;
const POLL_MS = 30_000;

export const saved = $state({ items: [] as SavedItem[], loaded: false, tab: "flag" as SavedKind });

/** Anything with the two ids that saving needs. A MessageView fits. */
export interface MessageRef { id: string; roomId: string }

export const isSaved = (messageId: string, kind: SavedKind) => saved.items.some((i) => i.messageId === messageId && i.kind === kind);
export const savedOf = (kind: SavedKind) => saved.items.filter((i) => i.kind === kind);
/** Number of reminders that fired and wait for you. The Saved rail item shows it. */
export const savedBadge = () => saved.items.filter((i) => i.kind === "reminder" && i.due).length;

export async function loadSaved() {
  try {
    saved.items = await api.saved();
    saved.loaded = true;
  } catch (e) {
    notify(errText(e));
  }
}

const bridgeOn = () => isTauri && app.settings.bridge !== false && !!app.me;

/** Runs a bridge call with the shared SDK. A failure returns null, because the local state stays valid. */
async function withSdk<T>(run: (sdk: unknown) => Promise<T>): Promise<T | null> {
  if (!bridgeOn()) return null;
  try {
    return await run(await getSdk(await api.accessToken()));
  } catch (e) {
    reportFail("saved", "The SDK did not start", e);
    return null;
  }
}

/** Saves a message. A reminder needs at. */
export async function saveAs(m: MessageRef, kind: SavedKind, at: Date | null = null) {
  try {
    await api.saveMessage(m.id, kind, at ? at.toISOString() : null, m.roomId);
    await loadSaved();
  } catch (e) {
    notify(errText(e));
    return;
  }
  if (kind === "flag") {
    if (savedOf("flag").length >= FLAG_WARN_AT) notify(t("notice.saved.flagsWarn", { n: savedOf("flag").length }));
    const url = await withSdk((sdk) => createFlag(sdk, m.roomId, m.id));
    if (url) { await api.setRemoteFlag(m.id, url).catch(() => {}); await loadSaved(); }
  }
}

export async function unsave(messageId: string, kind: SavedKind) {
  const remote = saved.items.find((i) => i.messageId === messageId && i.kind === kind)?.remoteId;
  try {
    await api.unsaveMessage(messageId, kind);
    saved.items = saved.items.filter((i) => !(i.messageId === messageId && i.kind === kind));
  } catch (e) {
    notify(errText(e));
    return;
  }
  if (kind === "flag" && remote) void withSdk((sdk) => deleteFlag(sdk, remote));
}

/** Flags the message, or removes the flag when it exists. */
export async function toggleFlag(m: MessageRef) {
  if (isSaved(m.id, "flag")) await unsave(m.id, "flag");
  else await saveAs(m, "flag");
}

export interface RemindPreset { id: string; label: string; at: Date }

/** The times of the "Remind me" menu. The custom time is not in the list. */
export function remindPresets(now: Date = new Date()): RemindPreset[] {
  const plus = (min: number) => new Date(now.getTime() + min * 60_000);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [
    { id: "20m", label: "In 20 minutes", at: plus(20) },
    { id: "1h", label: "In 1 hour", at: plus(60) },
    { id: "3h", label: "In 3 hours", at: plus(180) },
    { id: "tomorrow", label: "Tomorrow at 9:00", at: tomorrow },
  ];
}

/** Sets a reminder. Webex allows reminders up to 28 days, rustyex has no limit. */
export async function remindAt(m: MessageRef, at: Date) {
  if (!(at.getTime() > Date.now())) { notify(t("composer.future")); return; }
  await saveAs(m, "reminder", at);
}

export async function readLater(m: MessageRef) {
  await saveAs(m, "later");
}

/** Opens the message in its space. */
export function openSaved(i: SavedItem) {
  void jumpToMessage(i.roomId, i.messageId, i.parentId);
}

/** Asks the core for reminders that are due. The core shows the desktop notification. */
export async function checkReminders() {
  try {
    const fired = await api.fireDueReminders();
    if (fired.length === 0) return;
    await loadSaved();
    for (const i of fired.slice(0, 3)) {
      const text = i.deleted ? t("notice.saved.deleted") : (i.roomTitle ? i.roomTitle + ": " : "") + i.text;
      notify(t(i.missed ? "notice.saved.missed" : "notice.saved.reminder", { text }), { label: t("notice.open"), run: () => openSaved(i) });
    }
  } catch {
    // The core is not ready yet. The next poll tries again.
  }
}

/** Adds the flags of Webex that rustyex does not know. Removes local flags that Webex dropped. */
async function pullFlags() {
  const remote = await withSdk((sdk) => listFlags(sdk));
  if (!remote) return;
  const known = new Map(savedOf("flag").map((i) => [i.messageId, i]));
  let changed = false;
  for (const f of remote) {
    if (known.has(f.messageId)) continue;
    try { await api.saveMessage(f.messageId, "flag", null, f.roomId); await api.setRemoteFlag(f.messageId, f.remoteId); changed = true; } catch { /* skip */ }
  }
  const live = new Set(remote.map((f) => f.messageId));
  for (const i of known.values()) {
    if (i.remoteId && !live.has(i.messageId)) { await api.unsaveMessage(i.messageId, "flag").catch(() => {}); changed = true; }
  }
  if (changed) await loadSaved();
}

let started = false;

async function tick() {
  if (app.phase !== "ready") return;
  if (!started) {
    started = true;
    await loadSaved();
    void pullFlags();
  }
  await checkReminders();
}

// The poll starts when this module loads. It does nothing before the session is ready.
if (typeof window !== "undefined") {
  setTimeout(() => void tick(), 3000);
  setInterval(() => void tick(), POLL_MS);
}
