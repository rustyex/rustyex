// Meeting reactions and raised hands. The pure parts live here so that tests can cover them.
import type { Participant } from "./model";

/** The reactions of the Webex SDK. The type is the id that Meeting.sendReaction takes. */
export const REACTIONS = [
  { type: "thumb_up", emoji: "👍", label: "Thumbs up" },
  { type: "clap", emoji: "👏", label: "Clap" },
  { type: "heart", emoji: "❤️", label: "Heart" },
  { type: "haha", emoji: "😃", label: "Laugh" },
  { type: "wow", emoji: "😮", label: "Wow" },
  { type: "celebrate", emoji: "🎉", label: "Celebrate" },
  { type: "sad", emoji: "😥", label: "Sad" },
  { type: "thumb_down", emoji: "👎", label: "Thumbs down" },
] as const;

export type ReactionType = (typeof REACTIONS)[number]["type"];

/** A reaction that floats over the call for a few seconds. */
export interface FloatingReaction {
  id: number;
  type: string;
  emoji: string;
  name: string;
  at: number;
}

/** How long a reaction stays on screen, in ms. */
export const REACTION_TTL_MS = 4000;
/** The most reactions on screen at one time. */
export const MAX_FLOATING = 12;

/** The emoji for a reaction type. An unknown type gives null. */
export function emojiFor(type: string): string | null {
  return REACTIONS.find((r) => r.type === type)?.emoji ?? null;
}

/** Adds a reaction to the list. Drops expired ones and keeps the newest MAX_FLOATING. */
export function addReaction(list: FloatingReaction[], next: FloatingReaction, now: number): FloatingReaction[] {
  return [...pruneReactions(list, now), next].slice(-MAX_FLOATING);
}

/** Removes reactions that are older than the time to live. */
export function pruneReactions(list: FloatingReaction[], now: number): FloatingReaction[] {
  return list.filter((r) => now - r.at < REACTION_TTL_MS);
}

/** People with a raised hand first, in the order of their names. Others keep their order. */
export function sortByHand(list: Participant[]): Participant[] {
  const raised = list.filter((p) => p.handRaised).sort((a, b) => a.name.localeCompare(b.name));
  return [...raised, ...list.filter((p) => !p.handRaised)];
}

/** Number of raised hands. */
export function raisedCount(list: Participant[]): number {
  return list.filter((p) => p.handRaised).length;
}

/** True when my own hand is up. */
export function selfRaised(list: Participant[]): boolean {
  return list.some((p) => p.self && p.handRaised);
}

/** A short line for the live region, for example "Priya Nair raised a hand". */
export function handSummary(list: Participant[]): string {
  const names = list.filter((p) => p.handRaised).map((p) => p.name);
  if (names.length === 0) return "";
  if (names.length === 1) return names[0] + " raised a hand";
  return names.length + " people raised a hand";
}
