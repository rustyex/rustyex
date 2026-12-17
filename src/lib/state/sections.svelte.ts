import type { RoomView } from "../types";
import { app } from "./core.svelte";
import type { Chip } from "./core.svelte";

// ---------- sections ----------

export interface RoomGroup { title: string; rooms: RoomView[] }
export interface Section { key: string; title: string; groups: RoomGroup[]; count: number }

const byActivity = (a: RoomView, b: RoomView) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "");

export function matchesChip(r: RoomView, chip: Chip): boolean {
  switch (chip) {
    case "unread": return r.unreadCount > 0;
    case "direct": return r.isDirect;
    case "spaces": return !r.isDirect;
    case "mentions": return r.mentionCount > 0;
    default: return true;
  }
}

export function buildSections(rooms: RoomView[], filter: string, chip: Chip = "all"): Section[] {
  const q = filter.trim().toLowerCase();
  const list = rooms
    .filter((r) => matchesChip(r, chip))
    .filter((r) => !q || r.title.toLowerCase().includes(q) || (r.teamName ?? "").toLowerCase().includes(q) || (r.folder ?? "").toLowerCase().includes(q))
    .sort(byActivity);
  const pinned = list.filter((r) => r.pinned);
  const rest = list.filter((r) => !r.pinned);
  const foldered = rest.filter((r) => r.folder);
  const afterFolder = rest.filter((r) => !r.folder);
  const teamRooms = afterFolder.filter((r) => r.teamId);
  const direct = afterFolder.filter((r) => !r.teamId && r.isDirect);
  const spaces = afterFolder.filter((r) => !r.teamId && !r.isDirect);

  const group = (items: RoomView[], key: (r: RoomView) => string) => {
    const m = new Map<string, RoomView[]>();
    for (const r of items) {
      const k = key(r);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([title, rooms]) => ({ title, rooms }));
  };

  const defs: Section[] = [
    { key: "pinned", title: "Pinned", groups: [{ title: "", rooms: pinned }], count: pinned.length },
    { key: "folders", title: "Folders", groups: group(foldered, (r) => r.folder ?? ""), count: foldered.length },
    { key: "teams", title: "Teams", groups: group(teamRooms, (r) => r.teamName ?? "Team"), count: teamRooms.length },
    { key: "direct", title: "Direct", groups: [{ title: "", rooms: direct }], count: direct.length },
    { key: "spaces", title: "Spaces", groups: [{ title: "", rooms: spaces }], count: spaces.length },
  ];
  return defs.filter((s) => s.count > 0);
}

/** Rooms in the order that the room list shows them. Collapsed sections are skipped. */
export function visibleRooms(): RoomView[] {
  return buildSections(app.rooms, app.roomFilter, app.chip)
    .filter((s) => !app.collapsed[s.key])
    .flatMap((s) => s.groups.flatMap((g) => g.rooms));
}

export function folderNames(): string[] {
  return [...new Set(app.rooms.map((r) => r.folder).filter((f): f is string => !!f))].sort();
}

export function toggleSection(key: string) {
  app.collapsed[key] = !app.collapsed[key];
  try { localStorage.setItem("rustex.collapsed", JSON.stringify(app.collapsed)); } catch { /* ignore */ }
}
