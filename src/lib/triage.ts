// Keyboard triage of a list, such as the inbox. Pure logic.

export type TriageAction = "next" | "prev" | "done" | "remind" | "reply" | "open";

export interface TriageKey {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** The action for a key press, or null. A modifier or a text field turns triage off. */
export function triageAction(e: TriageKey, typing: boolean): TriageAction | null {
  if (typing || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
  switch (e.key.toLowerCase()) {
    case "j": return "next";
    case "k": return "prev";
    case "e": return "done";
    case "h": return "remind";
    case "r": return "reply";
    case "enter": return "open";
    default: return null;
  }
}

/** The index after a step. It stops at both ends. An empty list gives -1. */
export function stepIndex(index: number, count: number, delta: 1 | -1): number {
  if (count <= 0) return -1;
  if (index < 0) return delta > 0 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, index + delta));
}

/** The index to select after the item at "removed" left a list that now has "count" items. */
export function indexAfterRemove(removed: number, count: number): number {
  if (count <= 0) return -1;
  return Math.min(removed, count - 1);
}

/** The hints of the footer. */
export const TRIAGE_HINTS: { keys: string[]; label: string }[] = [
  { keys: ["J", "K"], label: "Move" },
  { keys: ["E"], label: "Done" },
  { keys: ["H"], label: "Remind me" },
  { keys: ["R"], label: "Reply" },
  { keys: ["Enter"], label: "Open" },
];
