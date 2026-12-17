// Text for the repair panel. Pure code.
import type { RepairInfo, SearchRebuild, UnreadRecount } from "./api/repair";

/** Formats a byte count, for example "4.1 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + " " + units[i];
}

const plural = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);

export function describeInfo(i: RepairInfo): string {
  return plural(i.messages, "message") + " in " + plural(i.rooms, "space") + ", " + formatBytes(i.dbBytes) + " on disk.";
}

export function describeSearch(r: SearchRebuild): string {
  return "Indexed " + plural(r.messages, "message") + ", " + plural(r.files, "file") + " and " + plural(r.people, "person", "people") + ".";
}

export function describeUnread(r: UnreadRecount): string {
  const base = r.totalUnread === 0 ? "No unread messages." : plural(r.totalUnread, "unread message") + " in " + plural(r.roomsWithUnread, "space") + ".";
  return r.markersAdded > 0 ? base + " Fixed " + plural(r.markersAdded, "space") + " without a read marker." : base;
}

export function describeServer(status: "off" | "unavailable" | "done", moved: number): string {
  if (status === "off") return "Skipped. Extended Webex features are off.";
  if (status === "unavailable") return "Skipped. This needs the Webex SDK.";
  return moved === 0 ? "Read state matches Webex." : "Updated " + plural(moved, "space") + " from Webex.";
}
