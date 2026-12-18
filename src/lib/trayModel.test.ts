import { describe, expect, it } from "vitest";
import { nextMeeting, TRAY_LABEL_KEYS, trayInfo, trayLabels, trayUnread } from "./trayModel";
import { en } from "./i18n/en";

const iso = (ms: number) => new Date(ms).toISOString();
const now = Date.UTC(2026, 11, 14, 10, 0);
const m = (id: string, startMin: number, endMin: number, title = id) => ({ id, title, webLink: "https://x/" + id, start: iso(now + startMin * 60000), end: iso(now + endMin * 60000) });

describe("nextMeeting", () => {
  it("picks the earliest meeting that has not ended", () => {
    const list = [m("late", 120, 150), m("past", -90, -30), m("soon", 15, 45)];
    expect(nextMeeting(list, now)?.id).toBe("soon");
  });
  it("keeps a running meeting", () => {
    expect(nextMeeting([m("now", -10, 20), m("later", 60, 90)], now)?.id).toBe("now");
  });
  it("returns null without a meeting", () => {
    expect(nextMeeting([m("past", -90, -30)], now)).toBeNull();
    expect(nextMeeting([], now)).toBeNull();
  });
});

describe("trayUnread", () => {
  it("skips muted and silenced spaces", () => {
    const rooms = [
      { unreadCount: 2, muted: false },
      { unreadCount: 5, muted: true },
      { unreadCount: 7, muted: false, notify: "off" },
      { unreadCount: 1, muted: false, notify: "all" },
    ];
    expect(trayUnread(rooms)).toBe(3);
  });
});

describe("trayInfo", () => {
  it("joins the parts", () => {
    const info = trayInfo({ rooms: [{ unreadCount: 4, muted: false }], meetings: [m("a", 5, 35, "Standup") as never], now, quietEnabled: true, quietActive: false, formatTime: () => "10:05" });
    expect(info).toEqual({ unread: 4, nextTitle: "Standup", nextTime: "10:05", nextLink: "https://x/a", quietEnabled: true, quietActive: false, focusActive: false });
  });
  it("passes the focus state on", () => {
    const base = { rooms: [], meetings: [] as never[], now, quietEnabled: false, quietActive: false, formatTime: () => "" };
    expect(trayInfo(base).focusActive).toBe(false);
    expect(trayInfo({ ...base, focusActive: true }).focusActive).toBe(true);
  });
  it("has no meeting fields without a meeting", () => {
    const info = trayInfo({ rooms: [], meetings: [] as never[], now, quietEnabled: false, quietActive: false, formatTime: () => "" });
    expect(info.nextTitle).toBeNull();
    expect(info.nextLink).toBeNull();
  });
});

describe("trayLabels", () => {
  it("fills every field from the catalog and keeps the placeholders", () => {
    const labels = trayLabels((key) => en[key]);
    expect(Object.keys(labels).sort()).toEqual(Object.keys(TRAY_LABEL_KEYS).sort());
    expect(labels.next).toBe("Next: {title}, {time}");
    expect(labels.quit).toBe("Quit rustyex");
  });
});
