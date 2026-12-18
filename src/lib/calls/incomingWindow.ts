// The small window of an incoming call. The main window owns the call and drives this window.
// This module is pure. The host in incomingHost.svelte.ts gives it the Tauri commands and events.
import type { RoomView } from "../types";

export type IncomingAction = "video" | "audio" | "decline";

/** What the main window sends to the incoming window. */
export interface IncomingPayload {
  /** Changes with each call. An action for an old id is ignored. */
  id: number;
  callerName: string;
  avatar: string | null;
  /** Seed for the avatar color. The direct space id when known. */
  avatarId: string;
  theme: string;
  palette: string;
  transparency: "full" | "reduced";
}

/** The action that the incoming window sends back. */
export interface IncomingActionMessage { id: number; action: IncomingAction }

/** Event names. The capability file incoming.json allows the incoming window to listen and to emit to main. */
export const EV_CALL = "incoming-call";
export const EV_READY = "incoming-ready";
export const EV_ACTION = "incoming-action";

const ACTIONS: readonly IncomingAction[] = ["video", "audio", "decline"];

/** Checks a message from the other window. */
export function parseAction(raw: unknown): IncomingActionMessage | null {
  const m = raw as Partial<IncomingActionMessage> | null;
  if (!m || typeof m.id !== "number" || !ACTIONS.includes(m.action as IncomingAction)) return null;
  return { id: m.id, action: m.action as IncomingAction };
}

/** The setting "Show incoming calls in a separate window". Missing means on. */
export const incomingWindowOn = (s: { incomingWindow?: boolean }): boolean => s.incomingWindow !== false;

/** Escape declines. Enter accepts with audio. */
export function actionFromKey(key: string): IncomingAction | null {
  if (key === "Escape") return "decline";
  if (key === "Enter") return "audio";
  return null;
}

/** The direct space with the caller. The SDK gives only a name, so the title must match. Two matches give null. */
export function directRoomFor(rooms: readonly RoomView[], name: string): RoomView | null {
  const want = name.trim().toLocaleLowerCase();
  if (!want) return null;
  const hits = rooms.filter((r) => r.isDirect && r.title.trim().toLocaleLowerCase() === want);
  return hits.length === 1 ? hits[0] : null;
}

/** The rustyex:// link that opens a space. */
export const spaceLink = (roomId: string): string => "rustyex://space/" + encodeURIComponent(roomId);

export interface IncomingDeps {
  open(): Promise<void>;
  close(focusMain: boolean): Promise<void>;
  send(payload: IncomingPayload): Promise<void>;
  attention(on: boolean): Promise<void>;
}

export interface SyncOptions {
  /** The setting "Show incoming calls in a separate window". */
  window: boolean;
  /** Bounce the dock icon and flash the taskbar button. */
  attention: boolean;
}

export interface IncomingController {
  /** Follows the ringing call. null means no call rings. */
  sync(next: IncomingPayload | null, opts: SyncOptions): void;
  /** The incoming window finished loading. Sends the caller again or closes a stale window. */
  ready(): void;
  /** An action from the incoming window. Returns the action for the current call, else null. */
  action(raw: unknown): IncomingAction | null;
  /** True while the incoming window is open. */
  readonly open: boolean;
}

const quiet = (p: Promise<void>) => { void p.catch(() => {}); };

export function createIncomingController(deps: IncomingDeps): IncomingController {
  let current: IncomingPayload | null = null;
  let windowOpen = false;
  let attention = false;
  // The call that got an answer in the small window. It may ring on until the service clears it.
  let answered: number | null = null;

  function setAttention(on: boolean) {
    if (on === attention) return;
    attention = on;
    quiet(deps.attention(on));
  }

  function closeWindow(focusMain: boolean) {
    if (!windowOpen) return;
    windowOpen = false;
    quiet(deps.close(focusMain));
  }

  return {
    get open() { return windowOpen; },
    sync(next, opts) {
      if (!next || next.id === answered) {
        current = null;
        closeWindow(false);
        setAttention(false);
        if (!next) answered = null;
        return;
      }
      const changed = current?.id !== next.id;
      current = next;
      setAttention(opts.attention);
      if (!opts.window) { closeWindow(false); return; }
      if (!windowOpen) {
        windowOpen = true;
        const id = next.id;
        void deps.open().then(
          () => { if (current?.id === id) quiet(deps.send(current)); },
          () => { if (current?.id === id) windowOpen = false; },
        );
      } else if (changed) {
        quiet(deps.send(next));
      }
    },
    ready() {
      if (current && windowOpen) quiet(deps.send(current));
      else { windowOpen = true; closeWindow(false); }
    },
    action(raw) {
      const msg = parseAction(raw);
      if (!msg || !current || msg.id !== current.id) return null;
      answered = msg.id;
      current = null;
      // An answer brings the main window with the call to the front.
      closeWindow(msg.action !== "decline");
      setAttention(false);
      return msg.action;
    },
  };
}
