// Pure logic of saved room filters and folders. The state is in filters.svelte.ts.
import type { RoomView } from "../types";
import { isVipRoom, type AttentionSettings } from "../attention";

export type FilterChip = "all" | "unread" | "direct" | "spaces" | "mentions" | "vip" | "archived";

/** The criteria of a room list filter. */
export interface FilterCriteria {
  chip: FilterChip;
  /** Only rooms in this folder. */
  folder: string | null;
  /** Text that the title, team or folder must contain. */
  query: string;
}

/** A named filter over the room list. */
export interface SavedFilter extends FilterCriteria {
  id: string;
  name: string;
}

export const MAX_NAME = 40;

export const isDefaultCriteria = (c: FilterCriteria) => c.chip === "all" && !c.folder && !c.query.trim();

export function sameCriteria(a: FilterCriteria, b: FilterCriteria): boolean {
  return a.chip === b.chip && (a.folder ?? null) === (b.folder ?? null) && a.query.trim().toLowerCase() === b.query.trim().toLowerCase();
}

/** The VIP chip needs the VIP list, so the caller passes the settings. */
export function chipMatches(r: RoomView, chip: FilterChip, att: AttentionSettings = {}): boolean {
  switch (chip) {
    case "vip": return isVipRoom(att, r);
    case "unread": return r.unreadCount > 0;
    case "direct": return r.isDirect;
    case "spaces": return !r.isDirect;
    case "mentions": return r.mentionCount > 0;
    default: return true;
  }
}

export function roomMatches(r: RoomView, c: FilterCriteria, att: AttentionSettings = {}): boolean {
  const q = c.query.trim().toLowerCase();
  if (!chipMatches(r, c.chip, att)) return false;
  if (c.folder && r.folder !== c.folder) return false;
  return !q || r.title.toLowerCase().includes(q) || (r.teamName ?? "").toLowerCase().includes(q) || (r.folder ?? "").toLowerCase().includes(q);
}

const CHIP_LABEL: Record<FilterChip, string> = { all: "", unread: "Unread", direct: "Direct", spaces: "Spaces", mentions: "Mentions", vip: "VIP", archived: "Archived" };

/** A name for a new filter, built from its criteria. */
export function suggestName(c: FilterCriteria): string {
  const parts = [CHIP_LABEL[c.chip], c.folder ?? "", c.query.trim() ? "\"" + c.query.trim() + "\"" : ""].filter(Boolean);
  return (parts.join(" ") || "Filter").slice(0, MAX_NAME);
}

/** Returns the trimmed name, or null when it is empty or taken. The compare ignores case. */
export function cleanName(name: string, taken: string[], current: string | null = null): string | null {
  const n = name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  if (!n) return null;
  const low = n.toLowerCase();
  if (taken.some((t) => t.toLowerCase() === low && t.toLowerCase() !== (current ?? "").toLowerCase())) return null;
  return n;
}

const CHIPS: FilterChip[] = ["all", "unread", "direct", "spaces", "mentions", "vip", "archived"];

/** Reads stored filters. Drops entries that are broken. */
export function parseFilters(json: string | null): SavedFilter[] {
  if (!json) return [];
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: SavedFilter[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const f = x as Record<string, unknown>;
    if (typeof f.id !== "string" || typeof f.name !== "string" || !f.name.trim()) continue;
    const chip = CHIPS.includes(f.chip as FilterChip) ? (f.chip as FilterChip) : "all";
    out.push({ id: f.id, name: f.name.slice(0, MAX_NAME), chip, folder: typeof f.folder === "string" && f.folder ? f.folder : null, query: typeof f.query === "string" ? f.query : "" });
  }
  return out;
}

/** Reads a stored list of folder names. */
export function parseFolders(json: string | null): string[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json);
    return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === "string" && !!x.trim()))] : [];
  } catch { return []; }
}

/** All folder names, from rooms and from empty folders. Sorted. */
export function allFolders(rooms: RoomView[], empty: string[]): string[] {
  return [...new Set([...rooms.map((r) => r.folder).filter((f): f is string => !!f), ...empty])].sort((a, b) => a.localeCompare(b));
}

/** Returns the clean folder name, or an error text. A rename to the same name with other case is allowed. */
export function checkFolderName(name: string, existing: string[], current: string | null = null): { ok: true; name: string } | { ok: false; error: string } {
  const n = name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  if (!n) return { ok: false, error: "Enter a folder name." };
  const clash = existing.some((f) => f.toLowerCase() === n.toLowerCase() && f !== current);
  if (clash) return { ok: false, error: "A folder with this name exists." };
  return { ok: true, name: n };
}

/** Ids of the rooms in a folder. */
export const roomsInFolder = (rooms: RoomView[], folder: string) => rooms.filter((r) => r.folder === folder).map((r) => r.id);
