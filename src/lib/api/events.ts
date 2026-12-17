// The core-event channel. In a plain browser the mock emits the events.
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { CoreEvent } from "../types";
import { mockOnCoreEvent } from "../mock/events";
import { isTauri } from "./tauri";

export function onCoreEvent(handler: (e: CoreEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return mockOnCoreEvent(handler);
  return listen<CoreEvent>("core-event", (e) => handler(e.payload));
}
