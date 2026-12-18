// Demo records for the Webex SDK status panel in Settings, Advanced.
// Most features work. Notification levels show a recent failure and server search has no call yet.
import { seedStatus, statusEmpty } from "../bridge/status";

const MIN = 60_000;
let seeded = false;

/** Fills the status store with demo records. It seeds once, and again after a logout cleared the store. */
export function seedDemoSdkStatus(now = Date.now()): void {
  if (seeded && !statusEmpty()) return;
  seeded = true;
  seedStatus({
    avatars: { okAt: now - 3 * MIN },
    reactions: { okAt: now - 1 * MIN },
    readMarkers: { okAt: now - 2 * MIN },
    saved: { okAt: now - 20 * MIN, failAt: now - 40 * MIN, reason: "Could not create the flag WebexHttpError HTTP 429", fails: 1 },
    notifyLevels: { okAt: now - 120 * MIN, failAt: now - 5 * MIN, reason: "Could not set the level WebexHttpError HTTP 403", fails: 2 },
    favorites: { okAt: now - 4 * MIN },
    live: { okAt: now - 6 * MIN },
  });
}
