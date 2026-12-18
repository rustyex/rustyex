// The Spotlight index of spaces and people. It runs on macOS and stays quiet elsewhere.
// A click on a result arrives as a rustyex:// link, so no UI code is needed for it.
import { api, isTauri } from "../api";
import { isMac } from "../platform";
import { buildEntries, diffEntries, type Indexed, type SpotlightEntry } from "../spotlight";
import { app } from "./core.svelte";
import { contacts } from "./contacts.svelte";
import { displayTitle } from "./spaceTitle";

const KEY = "rustyex.spotlight";
const DELAY = 1500;

function readEnabled(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}

export const spotlight = $state({ enabled: readEnabled() });

/** The index only exists on a Mac. The demo build has a mock, so a browser can test the flow. */
export const spotlightSupported = isMac || !isTauri;

export function setSpotlightEnabled(on: boolean) {
  spotlight.enabled = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* The choice stays for this session. */ }
}

/** The entries for the current rooms and contacts. It reads reactive state. */
export function wantedEntries(): SpotlightEntry[] {
  if (!spotlight.enabled || !spotlightSupported) return [];
  return buildEntries(app.rooms, contacts.book.contacts, displayTitle);
}

// What the index holds right now. null means that the index state is unknown, so the next sync starts clean.
let indexed: Indexed | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let chain: Promise<void> = Promise.resolve();

async function apply(wanted: SpotlightEntry[]) {
  try {
    if (indexed === null) {
      // After a start the old index may hold spaces that are gone. Start clean.
      await api.spotlightClear();
      indexed = new Map();
    }
    const d = diffEntries(indexed, wanted);
    if (d.remove.length) await api.spotlightRemove(d.remove);
    if (d.upsert.length) await api.spotlightIndex(d.upsert);
    indexed = d.next;
  } catch {
    // The next change tries again from a clean state.
    indexed = null;
  }
}

/** Schedules an update of the index. Quick changes in a row count once. */
export function syncSpotlight(wanted: SpotlightEntry[]) {
  clearTimeout(timer);
  timer = setTimeout(() => { chain = chain.then(() => apply(wanted)); }, DELAY);
}

/** Forgets the state of the index. Rust removes the items itself when the user logs out. */
export function resetSpotlight() {
  clearTimeout(timer);
  indexed = null;
}
