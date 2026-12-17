// Shared UI state and actions. Components read from "app" and call the functions.
// The code lives in src/lib/state/*.svelte.ts. This file re-exports it.
import { tick } from "svelte";
import { isTauri } from "./api";

export * from "./state/core.svelte";
export * from "./state/sections.svelte";
export * from "./state/session.svelte";
export * from "./state/presence.svelte";
export * from "./state/quiet.svelte";
export * from "./state/clipboard.svelte";
export * from "./state/views.svelte";
export * from "./state/rooms.svelte";
export * from "./state/threads.svelte";
export * from "./state/messages.svelte";
export * from "./state/events.svelte";
export * from "./state/spaces.svelte";
export * from "./state/files.svelte";
export * from "./state/settings.svelte";
export * from "./state/overlays.svelte";

export type { SearchHit } from "./types";
export { tick, isTauri };
