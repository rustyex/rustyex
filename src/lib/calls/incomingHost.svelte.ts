// Runs in the main window. It shows a ringing call in the small incoming window, bounces the
// dock icon and turns a choice in the small window into acceptIncoming or declineIncoming.
// In demo mode the mock commands only keep the state, because a browser has no native window.
import { api, isTauri } from "../api";
import { app } from "../state/core.svelte";
import { acceptIncoming, call, declineIncoming, startTestIncoming } from "./service.svelte";
import { createIncomingController, directRoomFor, incomingWindowOn, EV_ACTION, EV_CALL, EV_READY, type IncomingPayload } from "./incomingWindow";
import { untrack } from "svelte";

function payloadOf(callerName: string, startedAt: number): IncomingPayload {
  const room = directRoomFor(app.rooms, callerName);
  const root = typeof document !== "undefined" ? document.documentElement : null;
  return {
    id: startedAt,
    callerName,
    avatar: room?.avatar ?? null,
    avatarId: room?.id ?? callerName,
    theme: app.settings.theme,
    palette: app.settings.palette,
    transparency: root?.dataset.transparency === "reduced" ? "reduced" : "full",
  };
}

/** Starts the host. Call it once in the main window. Returns a function that stops it. */
export function initIncomingWindow(): () => void {
  const offs: (() => void)[] = [];
  let gone = false;
  const ctl = createIncomingController({
    open: () => api.openIncomingWindow(),
    close: (focusMain) => api.closeIncomingWindow(focusMain),
    send: async (p) => {
      if (!isTauri) return;
      const { emitTo } = await import("@tauri-apps/api/event");
      await emitTo("incoming", EV_CALL, p);
    },
    attention: (on) => api.setCallAttention(on),
  });

  if (isTauri) {
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const subs = await Promise.all([
        listen(EV_READY, () => ctl.ready()),
        // Only debug builds send this event. See test_incoming in src-tauri/src/incoming.rs.
        listen<string>("test-incoming", (e) => startTestIncoming(typeof e.payload === "string" ? e.payload : "Test caller")),
        listen(EV_ACTION, (e) => {
          const action = ctl.action(e.payload);
          if (action === "video") void acceptIncoming(true);
          else if (action === "audio") void acceptIncoming(false);
          else if (action === "decline") void declineIncoming();
        }),
      ]);
      if (gone) subs.forEach((off) => off());
      else offs.push(...subs);
    }).catch(() => {});
  }

  const stop = $effect.root(() => {
    $effect(() => {
      const inc = call.incoming;
      const opts = { window: incomingWindowOn(app.settings), attention: true };
      untrack(() => ctl.sync(inc ? payloadOf(inc.callerName, inc.startedAt) : null, opts));
    });
  });

  return () => {
    gone = true;
    stop();
    ctl.sync(null, { window: false, attention: false });
    offs.forEach((off) => off());
  };
}
