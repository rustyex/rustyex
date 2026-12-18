import { describe, expect, it } from "vitest";
import { activeRooms, archiveRoom, EMPTY_STATES, quietCounts, setLowPriority } from "./spaceStates";
import { trayUnread } from "./trayModel";

const room = (id: string, unread: number, extra = {}) => ({ id, lastActivity: "2026-12-17T10:00:00Z", unreadCount: unread, mentionCount: 0, muted: false, ...extra });

// The dock badge, the tray and the rail count the same list. This is the same pipeline as countedRooms().
function counted(rooms: ReturnType<typeof room>[], states = EMPTY_STATES) {
  return activeRooms(states, rooms).map((r) => quietCounts(states, r));
}

describe("unread count for the dock badge and the tray", () => {
  it("counts every normal space", () => {
    expect(trayUnread(counted([room("a", 2), room("b", 3)]))).toBe(5);
  });
  it("leaves out an archived space", () => {
    const rooms = [room("a", 2), room("b", 3)];
    const states = archiveRoom(EMPTY_STATES, rooms[1]);
    expect(trayUnread(counted(rooms, states))).toBe(2);
  });
  it("leaves out a low priority space", () => {
    const states = setLowPriority(EMPTY_STATES, "b", true);
    expect(trayUnread(counted([room("a", 2), room("b", 3)], states))).toBe(2);
  });
  it("counts an archived space again after new activity", () => {
    const old = room("b", 3);
    const states = archiveRoom(EMPTY_STATES, old);
    const woke = { ...old, lastActivity: "2026-12-17T11:00:00Z" };
    expect(trayUnread(counted([woke], states))).toBe(3);
  });
});
