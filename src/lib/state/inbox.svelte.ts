// State of the unified unread inbox. It reads the cached messages of every space with unread messages.
import { api } from "../api";
import { t } from "../i18n.svelte";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { inboxRooms, sortInbox, unreadOf, type InboxItem } from "./inbox";
import { markRoomRead } from "./spaces.svelte";
import { inboxSourceRooms } from "./spaceStates.svelte";

export const inbox = $state({ items: [] as InboxItem[], loading: false, loaded: false });

let run = 0;

/** Loads the unread messages. A newer call replaces an older one that is still running. */
export async function loadInbox() {
  const id = ++run;
  inbox.loading = true;
  try {
    const rooms = inboxRooms(inboxSourceRooms());
    const lists = await Promise.all(rooms.map(async (r) => unreadOf(r, await api.messages(r.id))));
    if (id !== run) return;
    inbox.items = sortInbox(lists.flat());
    inbox.loaded = true;
  } catch (e) {
    if (id === run) notify(t("notice.inbox.loadFail", { error: errText(e) }));
  } finally {
    if (id === run) inbox.loading = false;
  }
}

/** Read markers belong to a space. This marks every message of the space as read. */
export async function markInboxRoomRead(roomId: string) {
  inbox.items = inbox.items.filter((i) => i.roomId !== roomId);
  await markRoomRead(roomId);
}

export async function markAllInboxRead() {
  const ids = [...new Set(inbox.items.map((i) => i.roomId))];
  inbox.items = [];
  await Promise.all(ids.map((id) => markRoomRead(id)));
}
