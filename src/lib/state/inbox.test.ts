import { describe, expect, it } from "vitest";
import type { MessageView, RoomView } from "../types";
import { inboxKey, inboxRooms, PER_ROOM, sortInbox, unreadOf, unreadTopLevel } from "./inbox";

const room = (o: Partial<RoomView>) => ({ id: "r1", title: "Alpha", isDirect: false, muted: false, unreadCount: 0, threadUnread: 0, ...o }) as RoomView;
const msg = (id: string, created: string, o: Partial<MessageView> = {}) => ({ id, created, parentId: null, isMine: false, mentionsMe: false, ...o }) as MessageView;

describe("unreadOf", () => {
  it("takes the newest messages of other people", () => {
    const list = [msg("a", "1"), msg("b", "2"), msg("c", "3", { isMine: true }), msg("d", "4"), msg("e", "5", { parentId: "a" })];
    const items = unreadOf(room({ unreadCount: 2 }), list);
    expect(items.map((i) => i.message.id)).toEqual(["b", "d"]);
    expect(items[0].roomTitle).toBe("Alpha");
  });
  it("leaves out thread replies from the count", () => {
    const list = [msg("a", "1"), msg("b", "2")];
    expect(unreadTopLevel(room({ unreadCount: 3, threadUnread: 3 }))).toBe(0);
    expect(unreadOf(room({ unreadCount: 3, threadUnread: 2 }), list).map((i) => i.message.id)).toEqual(["b"]);
  });
  it("caps one room", () => {
    const list = Array.from({ length: 100 }, (_, i) => msg("m" + i, String(i).padStart(3, "0")));
    expect(unreadOf(room({ unreadCount: 100 }), list)).toHaveLength(PER_ROOM);
  });
});

describe("inbox rooms", () => {
  it("skips muted and read rooms", () => {
    const rooms = [room({ id: "a", unreadCount: 1 }), room({ id: "b", muted: true, unreadCount: 4 }), room({ id: "c" })];
    expect(inboxRooms(rooms).map((r) => r.id)).toEqual(["a"]);
    expect(inboxKey(rooms)).toBe("a:1");
  });
  it("sorts newest first", () => {
    const items = ["1", "3", "2"].map((c) => ({ message: msg("m" + c, c), roomId: "r", roomTitle: "", isDirect: false, mentionsMe: false }));
    expect(sortInbox(items).map((i) => i.message.created)).toEqual(["3", "2", "1"]);
  });
});
