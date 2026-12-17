// Display rules for space titles and team icons. Pure code, so tests can run it without the UI.
import type { RoomView } from "../types";

type TeamRoom = Pick<RoomView, "title" | "teamId" | "teamName">;

/** Every Webex team has a default space. The API gives it the team name as title. The Webex app calls it General. */
export function isGeneralSpace(r: TeamRoom): boolean {
  if (!r.teamId || !r.teamName) return false;
  return r.title.trim().toLowerCase() === r.teamName.trim().toLowerCase();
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
