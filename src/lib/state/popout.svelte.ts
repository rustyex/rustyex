// A space in its own window. The main window opens it. The popped out window runs initPopout.
// Both windows get the same core events from Rust, so messages, edits and typing stay in sync.
import { api, onCoreEvent } from "../api";
import { t } from "../i18n.svelte";
import type { CoreEvent, RoomView } from "../types";
import { errText } from "../util";
import { displayTitle } from "./spaceTitle";
import { app, notify } from "./core.svelte";
import { applyHealth } from "./health.svelte";
import { addMessage, applyUpdate, removeMessage } from "./messages.svelte";
import { refreshRooms, selectRoom } from "./rooms.svelte";
import { applyTheme } from "./settings.svelte";
import { startAvatars } from "./avatars.svelte";
import { startPresence } from "./presence.svelte";
import { clearTyper, noteTyping } from "./typing.svelte";

/** Opens a space in a new window. An open window comes to the front. */
export async function popOutSpace(room: Pick<RoomView, "id" | "title" | "isDirect">) {
  try {
    await api.openSpaceWindow(room.id, displayTitle(room as RoomView));
  } catch (e) {
    notify(t("notice.popout.openFail", { error: errText(e) }));
  }
}

/** The space id of a popped out window, or null in the main window. */
export function popoutRoomId(search: string = typeof location === "undefined" ? "" : location.search): string | null {
  return new URLSearchParams(search).get("popout") || null;
}

/** The part of the core events that a popped out window needs. The main window does the rest, such as auto replies and reminders. */
export function handlePopoutEvent(e: CoreEvent, roomId: string) {
  switch (e.kind) {
    case "roomsChanged":
      void refreshRooms();
      break;
    case "messageAdded": {
      const m = e.message;
      if (m.roomId !== roomId) break;
      addMessage(m);
      clearTyper(m.roomId, m.authorId);
      if (!m.isMine && !m.parentId && document.hasFocus()) api.markRead(m.roomId).catch(() => {});
      break;
    }
    case "messageUpdated":
      if (e.message.roomId === roomId) applyUpdate(e.message);
      break;
    case "messageRemoved":
      if (e.roomId === roomId) removeMessage(e.roomId, e.messageId);
      break;
    case "typing":
      if (e.roomId === roomId) noteTyping(e.roomId, e.personId, e.name);
      break;
    case "connectionChanged":
      app.conn = e.status;
      break;
    case "tokenRefreshed":
      applyHealth("tokenRefreshed");
      break;
    case "refreshFailed":
      applyHealth("refreshFailed");
      break;
    case "sessionEnded":
      app.sessionEnded = true;
      applyHealth("sessionEnded");
      break;
  }
}

/** Loads the state of one space for a popped out window. Returns a function that stops the listener. */
export async function initPopout(roomId: string): Promise<() => void> {
  applyTheme();
  try {
    if ((await api.sessionStatus()) !== "loggedIn") {
      app.loginError = t("notice.popout.loginFirst");
      app.phase = "login";
      return () => {};
    }
    const [me, settings] = await Promise.all([api.me(), api.getSettings().catch(() => app.settings)]);
    app.me = me;
    app.settings = settings;
    applyTheme();
    app.rooms = await api.rooms();
    app.phase = "ready";
    startPresence();
    void startAvatars();
    const off = await onCoreEvent((e) => handlePopoutEvent(e, roomId));
    if (app.rooms.some((r) => r.id === roomId)) await selectRoom(roomId);
    return off;
  } catch (e) {
    app.loginError = errText(e);
    app.phase = "login";
    return () => {};
  }
}
