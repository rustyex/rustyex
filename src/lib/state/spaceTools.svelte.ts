// Space tools. Jump to a date and export a space.
import { tick } from "svelte";
import { t, tn } from "../i18n.svelte";
import { api } from "../api";
import type { RoomView } from "../types";
import { errText, formatDate } from "../util";
import { app, notify } from "./core.svelte";
import { loadOlderFor, selectRoom } from "./rooms.svelte";
import { dayStartMs, firstOnOrAfter, reachesDate } from "./jumpDate";
import { exportFileName, nameMap, toJson, toMarkdown } from "./exportSpace";
import { isMac } from "../platform";

// ---------- jump to date ----------

/** The space for which the date dialog is open. */
export const jumpDialog = $state<{ roomId: string | null }>({ roomId: null });

export function openJumpToDate(roomId: string) {
  app.menu = null;
  jumpDialog.roomId = roomId;
}

/** One page holds up to 50 messages. 200 pages reach back about 10000 messages. */
const MAX_DATE_PAGES = 200;

/**
 * Opens the space, loads older messages until the list reaches the day, and scrolls to the first
 * message on or after it. The cache answers first. Older pages come from Webex.
 */
export async function jumpToDate(roomId: string, day: string) {
  const start = dayStartMs(day);
  if (Number.isNaN(start)) { notify(t("notice.spaceTools.pickDate")); return; }
  await selectRoom(roomId);
  const list = () => app.messages[roomId] ?? [];
  if (list().length === 0) { notify(t("notice.spaceTools.noMessages")); return; }
  if (!reachesDate(list(), start) && !app.noMore[roomId]) notify(t("notice.spaceTools.loadingBack", { date: formatDate(new Date(start).toISOString()) }));
  app.loadingOlder = true;
  try {
    for (let page = 0; page < MAX_DATE_PAGES && !reachesDate(list(), start) && !app.noMore[roomId]; page++) {
      if ((await loadOlderFor(roomId)) === 0) break;
    }
  } catch (e) {
    notify(errText(e));
  } finally {
    app.loadingOlder = false;
  }
  const target = firstOnOrAfter(list(), start);
  if (!target) return;
  const at = new Date(target.created).getTime();
  if (at < start) notify(t("notice.spaceTools.noneAfter"));
  else if (!reachesDate(list(), start) && at > start + 86_400_000) notify(t("notice.spaceTools.historyLater"));
  await tick();
  app.jump = { id: target.id, n: (app.jump?.n ?? 0) + 1 };
}

// ---------- export ----------

/** Writes the cached messages of a space to a Markdown or JSON file. The save dialog picks the place. */
export async function exportSpace(room: RoomView, format: "md" | "json") {
  try {
    const messages = await api.exportMessages(room.id);
    if (messages.length === 0) { notify(t("notice.spaceTools.cacheEmpty")); return; }
    // The files table knows the names. Files stay as links.
    const names = nameMap(await api.roomFiles(room.id).catch(() => []));
    const text = format === "md" ? toMarkdown(room.title, messages, names) : toJson(room.title, room.id, messages, names);
    const saved = await api.saveTextFile(exportFileName(room.title, format), text);
    // Linux and Windows save to the Downloads folder without a dialog, so the path is part of the note.
    if (saved) notify(isMac ? tn("notice.spaceTools.exported", messages.length) : tn("notice.spaceTools.exportedTo", messages.length, { path: saved }));
  } catch (e) {
    notify(t("notice.spaceTools.exportFail", { error: errText(e) }));
  }
}
