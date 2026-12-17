// Display rules for space titles and team icons. Pure code, so tests can run it without the UI.
import type { RoomView } from "../types";
import { restIdToUuid } from "../bridge/reactions";

type TeamRoom = Pick<RoomView, "title" | "teamId" | "teamName"> & { id?: string };

let generalLookup: ((teamId: string) => string | undefined) | null = null;

/** Sets the lookup of the General space ids that the Webex SDK reported. It returns the uuid for a team id, or nothing when unknown. */
export function setGeneralLookup(fn: ((teamId: string) => string | undefined) | null): void {
  generalLookup = fn;
}

/** True when the room id is the General space that the SDK reported. The ids are compared as uuids. */
export function isKnownGeneral(roomId: string, generalUuid: string): boolean {
  return restIdToUuid(roomId) === restIdToUuid(generalUuid);
}

/**
 * Every Webex team has a default space. The Webex app calls it General.
 * When the SDK reported the General space of the team, only that space matches.
 * Without that, the rule is the title. The API gives the default space the team name as title.
 */
export function isGeneralSpace(r: TeamRoom): boolean {
  if (!r.teamId) return false;
  const known = r.id ? generalLookup?.(r.teamId) : undefined;
  if (known) return isKnownGeneral(r.id as string, known);
  if (!r.teamName) return false;
  return r.title.trim().toLowerCase() === r.teamName.trim().toLowerCase();
}

/** The General space of a team, or undefined. */
export function generalRoomOf<T extends TeamRoom>(rooms: T[], teamId: string): T | undefined {
  return rooms.find((r) => r.teamId === teamId && isGeneralSpace(r));
}

/** The title to show. API calls keep the real title. */
export function displayTitle(r: TeamRoom): string {
  return isGeneralSpace(r) ? "General" : r.title;
}

/** Moves the General space of a team to the front. The order of the other spaces stays. */
export function generalFirst<T extends TeamRoom>(rooms: T[]): T[] {
  return [...rooms.filter(isGeneralSpace), ...rooms.filter((r) => !isGeneralSpace(r))];
}

/** One or two capital letters for a team icon. Words split at spaces, underscores and dashes. */
export function teamInitials(name: string | null | undefined): string {
  const words = (name ?? "").split(/[\s_\-]+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = (w: string) => Array.from(w).filter((c) => /[\p{L}\p{N}]/u.test(c));
  const first = letters(words[0]);
  if (words.length === 1) return first.slice(0, 2).join("").toUpperCase() || "?";
  const last = letters(words[words.length - 1]);
  return ((first[0] ?? "") + (last[0] ?? "")).toUpperCase() || "?";
}
