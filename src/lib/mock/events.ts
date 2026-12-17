// The fake core-event stream of demo mode.
import type { CoreEvent, MessageView } from "../types";
import { state, ids, ME, LINES, rooms, NO_THREAD, store, threadNew, authorsFor, REPLY_LINES, view, listeners, emit, pushMessage } from "./core";

let timer: ReturnType<typeof setInterval> | null = null;

export function mockOnCoreEvent(handler: (e: CoreEvent) => void): Promise<() => void> {
  listeners.add(handler);
  if (!timer) {
    setTimeout(() => emit({ kind: "connectionChanged", status: "online" }), 600);
    // Someone types for a few seconds in a random space.
    setInterval(() => {
      if (!state.loggedIn) return;
      const room = rooms[Math.floor(Math.random() * rooms.length)];
      if (!room) return;
      const a = authorsFor(room).filter((x) => x.id !== ME.id)[0];
      if (a) emit({ kind: "typing", roomId: room.id, personId: a.id, name: a.name });
    }, 12_000);
    timer = setInterval(() => {
      if (!state.loggedIn) return;
      const room = rooms[Math.floor(Math.random() * rooms.length)];
      if (!room) return;
      const authors = authorsFor(room).filter((a) => a.id !== ME.id);
      const a = authors[Math.floor(Math.random() * authors.length)];
      const text = LINES[Math.floor(Math.random() * LINES.length)];
      const top = store.get(room.id) ?? [];
      if (top.length > 0 && Math.random() < 0.4) {
        const parent = top[Math.max(0, top.length - 1 - Math.floor(Math.random() * 12))];
        const reply: MessageView = {
          id: "m-live-" + ids.n++, roomId: room.id, parentId: parent.id, authorId: a.id, authorName: a.name, authorAvatar: null,
          text: REPLY_LINES[Math.floor(Math.random() * REPLY_LINES.length)], html: null, files: [], created: new Date().toISOString(),
          edited: false, isMine: false, replyCount: 0, mentionsMe: false, ...NO_THREAD,
        };
        pushMessage(reply);
        threadNew.set(parent.id, (threadNew.get(parent.id) ?? 0) + 1);
        emit({ kind: "messageAdded", message: view(reply) });
        emit({ kind: "messageUpdated", message: view(parent) });
        emit({ kind: "roomsChanged" });
        return;
      }
      const msg: MessageView = {
        id: "m-live-" + ids.n++, roomId: room.id, parentId: null, authorId: a.id, authorName: a.name, authorAvatar: null,
        text, html: null, files: [], created: new Date().toISOString(),
        edited: false, isMine: false, replyCount: 0, mentionsMe: false, ...NO_THREAD,
      };
      store.get(room.id)?.push(msg);
      room.lastActivity = msg.created;
      room.lastMessage = text.slice(0, 140);
      room.lastAuthor = a.name;
      room.unreadCount += 1;
      emit({ kind: "messageAdded", message: view(msg) });
    }, 25_000);
  }
  return Promise.resolve(() => { listeners.delete(handler); });
}
