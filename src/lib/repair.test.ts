import { describe, expect, it } from "vitest";
import { describeInfo, describeSearch, describeServer, describeUnread, formatBytes } from "./repair";

describe("formatBytes", () => {
  it("scales the unit", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(4_300_000)).toBe("4.1 MB");
    expect(formatBytes(52_000_000)).toBe("50 MB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3 GB");
  });
});

describe("repair texts", () => {
  it("describes the cache", () => {
    expect(describeInfo({ messages: 1, rooms: 2, files: 0, dbBytes: 2048 })).toBe("1 message in 2 spaces, 2 KB on disk.");
  });
  it("describes the search rebuild", () => {
    expect(describeSearch({ messages: 10, files: 1, people: 1 })).toBe("Indexed 10 messages, 1 file and 1 person.");
  });
  it("describes the unread recount", () => {
    expect(describeUnread({ roomsWithUnread: 0, totalUnread: 0, markersAdded: 0 })).toBe("No unread messages.");
    expect(describeUnread({ roomsWithUnread: 2, totalUnread: 5, markersAdded: 1 })).toBe("5 unread messages in 2 spaces. Fixed 1 space without a read marker.");
  });
  it("describes the server step", () => {
    expect(describeServer("off", 0)).toContain("off");
    expect(describeServer("unavailable", 0)).toContain("SDK");
    expect(describeServer("done", 0)).toBe("Read state matches Webex.");
    expect(describeServer("done", 3)).toBe("Updated 3 spaces from Webex.");
  });
});
