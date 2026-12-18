// The core-event channel. In a plain browser the mock emits the events.
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { CoreEvent } from "../types";
import { mockOnCoreEvent } from "../mock/events";
import { isTauri } from "./tauri";

/** An action from the menu bar item or the global shortcut. */
export type AppAction =
  | { action: "palette" | "new-message" | "toggle-quiet" | "toggle-focus" }
  | { action: "join"; title: string; webLink: string }
  /** A rustyex:// link arrived. The UI reads the queue with takeDeepLinks. */
  | { action: "deep-link" };

/** The app-action channel. A browser has no menu bar item or global shortcut, so nothing arrives. */
export function onAppAction(handler: (a: AppAction) => void): Promise<UnlistenFn> {
  if (!isTauri) return Promise.resolve(() => {});
  return listen<AppAction>("app-action", (e) => handler(e.payload));
}

export function onCoreEvent(handler: (e: CoreEvent) => void): Promise<UnlistenFn> {
  if (!isTauri) return mockOnCoreEvent(handler);
  return listen<CoreEvent>("core-event", (e) => handler(e.payload));
}
