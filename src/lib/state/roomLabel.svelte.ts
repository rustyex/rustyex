import { app } from "./core.svelte";
import { displayTitle } from "./spaceTitle";

/** Display title of a space by id. Falls back to the given title when the space is not in the list. */
export function roomLabel(roomId: string | null | undefined, fallback: string | null = null): string {
  const room = roomId ? app.rooms.find((r) => r.id === roomId) : undefined;
  return room ? displayTitle(room) : (fallback ?? "");
}
