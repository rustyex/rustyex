import type { RoomView } from "../types";
import { app } from "./core.svelte";
import type { Chip } from "./core.svelte";
import { allFolders, chipMatches } from "./filters";
import type { AttentionSettings } from "../attention";
import { listedRooms } from "./attention.svelte";
import { filters } from "./filters.svelte";
import { generalFirst } from "./spaceTitle";
import { DEFAULT_SORT, roomSortOf, sortRooms, type RoomSort } from "./roomSort";
import { lowIds } from "./spaceStates.svelte";
import { favoriteIds } from "./favorites.svelte";
import { favoriteSplit } from "../favorites";
import { t } from "../i18n.svelte";

// ---------- sections ----------

export interface RoomGroup { title: string; rooms: RoomView[]; teamId?: string }
export interface Section { key: string; title: string; groups: RoomGroup[]; count: number }

export function matchesChip(r: RoomView, chip: Chip, att: AttentionSettings = {}): boolean {
  return chipMatches(r, chip, att);
}

/** emptyFolders are shown as empty groups when no filter is on. fav holds the starred spaces of Webex. */
export function buildSections(rooms: RoomView[], filter: string, chip: Chip = "all", folder: string | null = null, emptyFolders: string[] = [], sort: RoomSort = DEFAULT_SORT, att: AttentionSettings = {}, low: ReadonlySet<string> = new Set(), fav: ReadonlySet<string> = new Set()): Section[] {
  const q = filter.trim().toLowerCase();
  const list = sortRooms(rooms
    .filter((r) => matchesChip(r, chip, att))
    .filter((r) => !folder || r.folder === folder)
    .filter((r) => !q || r.title.toLowerCase().includes(q) || (r.teamName ?? "").toLowerCase().includes(q) || (r.folder ?? "").toLowerCase().includes(q)), sort);
  // Favorites come first and show only there.
  const { fav: favList, rest: others } = favoriteSplit(list, fav);
  const pinned = others.filter((r) => r.pinned);
  // Low priority spaces go to the end of the list. A pinned space stays on top.
  const rest = others.filter((r) => !r.pinned && !low.has(r.id));
  const lowList = others.filter((r) => !r.pinned && low.has(r.id));
  const foldered = rest.filter((r) => r.folder);
  const afterFolder = rest.filter((r) => !r.folder);
  const teamRooms = afterFolder.filter((r) => r.teamId);
  // Direct chats and spaces share one list, sorted by the last activity.
  const chats = afterFolder.filter((r) => !r.teamId);
  const chatsTitle = chip === "direct" ? t("side.direct") : chip === "spaces" ? t("side.spaces") : t("section.chats");

  const group = (items: RoomView[], key: (r: RoomView) => string) => {
    const m = new Map<string, RoomView[]>();
    for (const r of items) {
      const k = key(r);
      const list = m.get(k);
      if (list) list.push(r);
      else m.set(k, [r]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([title, rooms]) => ({ title, rooms }));
  };
  const showEmpty = chip === "all" && !q && !folder;
  const folderGroups = group(foldered, (r) => r.folder ?? "");
  if (showEmpty) {
    for (const f of emptyFolders) if (!folderGroups.some((g) => g.title === f)) folderGroups.push({ title: f, rooms: [] });
    folderGroups.sort((a, b) => a.title.localeCompare(b.title));
  }

  const defs: Section[] = [
    { key: "favorites", title: t("section.favorites"), groups: [{ title: "", rooms: favList }], count: favList.length },
    { key: "pinned", title: t("section.pinned"), groups: [{ title: "", rooms: pinned }], count: pinned.length },
    { key: "folders", title: t("section.folders"), groups: folderGroups, count: foldered.length },
    { key: "teams", title: t("section.teams"), groups: group(teamRooms, (r) => r.teamName ?? t("section.team")).map((g) => ({ ...g, rooms: generalFirst(g.rooms), teamId: g.rooms[0]?.teamId ?? undefined })), count: teamRooms.length },
    { key: "chats", title: chatsTitle, groups: [{ title: "", rooms: chats }], count: chats.length },
    { key: "low", title: t("section.low"), groups: [{ title: "", rooms: lowList }], count: lowList.length },
  ];
  return defs.filter((s) => s.count > 0 || (s.key === "folders" && s.groups.length > 0));
}

/** The sort of the room list, from the settings. */
export function currentSort(): RoomSort {
  return roomSortOf(app.settings);
}

/** Rooms in the order that the room list shows them. Collapsed sections are skipped. */
export function visibleRooms(): RoomView[] {
  return buildSections(listedRooms(), app.roomFilter, app.chip, filters.folder, filters.emptyFolders, currentSort(), app.settings, lowIds(), favoriteIds())
    .filter((s) => !app.collapsed[s.key])
    .flatMap((s) => s.groups.flatMap((g) => g.rooms));
}

export function folderNames(): string[] {
  return allFolders(app.rooms, filters.emptyFolders);
}

export function toggleSection(key: string) {
  app.collapsed[key] = !app.collapsed[key];
  try { localStorage.setItem("rustyex.collapsed", JSON.stringify(app.collapsed)); } catch { /* ignore */ }
}
