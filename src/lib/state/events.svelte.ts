import { api } from "../api";
import type { CoreEvent } from "../types";
import { t } from "../i18n.svelte";
import { app, notify } from "./core.svelte";
import { displayTitle } from "./spaceTitle";
import { loadMentions } from "./views.svelte";
import { refreshRooms, jumpToMessage, selection } from "./rooms.svelte";
import { joinMeetingLink } from "../calls/entry";
import { refreshCallToken } from "../calls/service.svelte";
import { removeMessage, applyUpdate, addMessage } from "./messages.svelte";
import { clearTyper, noteTyping } from "./typing.svelte";
import { maybeAutoReply } from "./ownStatus.svelte";
import { wakeSpace } from "./spaceStates.svelte";
import { noteIncoming } from "./noReply.svelte";
import { applyHealth } from "./health.svelte";

/** Writes a line to ui.log in the log folder. That is ~/Library/Logs/rustyex on macOS and rustyex/logs
 *  in the local data folder elsewhere. Does nothing outside Tauri. */
function uiLog(msg: string) {
  if (typeof window === "undefined" || !(window as any).__TAURI_INTERNALS__) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg })).catch(() => {});
}

/** A click on a notification does not move the user when they chose another space in the last 10 seconds. */
const JUMP_GUARD_MS = 10_000;

async function openMessage(roomId: string, messageId: string) {
  let room = app.rooms.find((r) => r.id === roomId);
  if (!room) {
    await refreshRooms();
    room = app.rooms.find((r) => r.id === roomId);
  }
  if (!room) { notify(t("notice.events.spaceGone")); return; }
  if (app.selectedId !== roomId && Date.now() - selection.at < JUMP_GUARD_MS) {
    const title = displayTitle(room);
    notify(t("notice.events.newMessage", { title }), { label: t("notice.open"), run: () => void jumpToMessage(roomId, messageId) });
    return;
  }
  await jumpToMessage(roomId, messageId);
}

export function handleEvent(e: CoreEvent) {
  switch (e.kind) {
    case "roomsChanged":
      void refreshRooms();
      break;
    case "messageAdded": {
      const m = e.message;
      addMessage(m);
      clearTyper(m.roomId, m.authorId);
      if (!m.isMine) { wakeSpace(m.roomId); noteIncoming(m); }
      void maybeAutoReply(m);
      const room = app.rooms.find((r) => r.id === m.roomId);
      if (!room) { void refreshRooms(); break; }
      if (!m.isMine && !m.parentId) {
        if (m.roomId === app.selectedId && app.view === "messaging" && document.hasFocus()) api.markRead(m.roomId).catch(() => {});
        else {
          room.unreadCount += 1;
          if (m.mentionsMe) room.mentionCount += 1;
        }
        if (m.mentionsMe && app.view === "mentions") void loadMentions();
      }
      break;
    }
    case "messageUpdated":
      applyUpdate(e.message);
      break;
    case "messageRemoved":
      removeMessage(e.roomId, e.messageId);
      break;
    case "connectionChanged":
      app.conn = e.status;
      uiLog("conn " + e.status);
      break;
    case "typing":
      noteTyping(e.roomId, e.personId, e.name);
      break;
    case "tokenRefreshed":
      applyHealth("tokenRefreshed");
      void refreshCallToken();
      break;
    case "refreshFailed":
      applyHealth("refreshFailed");
      break;
    case "sessionEnded":
      app.sessionEnded = true;
      applyHealth("sessionEnded");
      break;
    case "openMessage":
      void openMessage(e.roomId, e.messageId);
      break;
    case "joinMeeting":
      void joinMeetingLink(e.webLink, e.title);
      break;
    case "syncError":
      uiLog("syncError " + e.error);
      notify(t("notice.events.syncError", { error: e.error }));
      break;
  }
}
