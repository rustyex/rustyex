// Back and forward through the visited spaces and views. The title bar and Cmd+[ and Cmd+] use it.
import { app } from "./core.svelte";
import { selectRoom } from "./rooms.svelte";
import { setView } from "./views.svelte";
import { back, emptyHistory, forward, prune, visit, type NavEntry } from "../navHistory";

export const nav = $state(emptyHistory());

/** Set while a step replays an entry, so that the replay does not become a new visit. */
let replaying = false;

/** Records the current view and space. Call it when either changes. */
export function recordVisit(view: string, roomId: string | null) {
  if (replaying) return;
  visit(nav, { view, roomId: view === "messaging" ? roomId : null });
}

/** Drops entries of spaces that left the list. */
export function pruneHistory() {
  if (!app.rooms.length) return;
  prune(nav, (id) => app.rooms.some((r) => r.id === id));
}

async function go(e: NavEntry | null) {
  if (!e) return;
  replaying = true;
  try {
    if (e.view === "messaging" && e.roomId) await selectRoom(e.roomId);
    else setView(e.view);
  } finally {
    // The effect that records visits runs after this tick.
    setTimeout(() => (replaying = false), 0);
  }
}

export function goBack() { void go(back(nav)); }
export function goForward() { void go(forward(nav)); }
