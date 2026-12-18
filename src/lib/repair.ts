// Text for the repair panel. Pure code.
import type { RepairInfo, SearchRebuild, UnreadRecount } from "./api/repair";
import { t, tn } from "./i18n.svelte";

/** Formats a byte count, for example "4.1 MB". */
export function formatBytes(n: number): string {
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + " " + units[i];
}

export function describeInfo(i: RepairInfo): string {
  return t("logic.repair.info", { messages: tn("logic.count.message", i.messages), rooms: tn("logic.count.space", i.rooms), size: formatBytes(i.dbBytes) });
}

export function describeSearch(r: SearchRebuild): string {
  return t("logic.repair.indexed", { messages: tn("logic.count.message", r.messages), files: tn("logic.count.file", r.files), people: tn("logic.count.person", r.people) });
}

export function describeUnread(r: UnreadRecount): string {
  const base = r.totalUnread === 0 ? t("logic.repair.unreadNone") : t("logic.repair.unreadSome", { count: tn("logic.count.unread", r.totalUnread), rooms: tn("logic.count.space", r.roomsWithUnread) });
  return r.markersAdded > 0 ? base + " " + t("logic.repair.unreadFixed", { rooms: tn("logic.count.space", r.markersAdded) }) : base;
}

export function describeServer(status: "off" | "unavailable" | "done", moved: number): string {
  if (status === "off") return t("logic.repair.serverOff");
  if (status === "unavailable") return t("logic.repair.serverNoSdk");
  return moved === 0 ? t("logic.repair.serverSame") : t("logic.repair.serverMoved", { rooms: tn("logic.count.space", moved) });
}
