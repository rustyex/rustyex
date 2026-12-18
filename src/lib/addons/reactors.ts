// Pure helpers for the reaction popover. The popover lists who reacted with one emoji.
import type { ReactionSummary } from "../types";
import { t as tr, tn } from "../i18n.svelte";

/** What the app knows about one person. */
export interface Who { name: string; avatar: string | null }

/** One row of the popover. */
export interface ReactorRow { id: string; name: string; avatar: string | null; /** Milliseconds since the Unix epoch, or null when unknown. */ at: number | null; me: boolean }

/**
 * Builds the rows of the popover for one pill. My row comes first. The others keep the order of the reactions.
 * `more` counts the people that Webex does not name.
 */
export function reactorRows(s: ReactionSummary, meId: string | undefined, lookup: (id: string) => Who | null): { rows: ReactorRow[]; more: number } {
  const rows = s.personIds.map((id, i): ReactorRow => {
    const who = lookup(id);
    const t = s.times?.[i] ?? 0;
    const me = id === meId;
    return { id, name: me ? tr("media.react.you") : who?.name || tr("media.react.unknown"), avatar: who?.avatar ?? null, at: t > 0 ? t : null, me };
  });
  rows.sort((a, b) => Number(b.me) - Number(a.me));
  return { rows, more: Math.max(0, s.count - s.personIds.length) };
}

/** Short hover text of a pill, for example "Priya, Jonas and 2 more reacted with 👍". */
export function reactionTip(emoji: string, count: number, names: string[]): string {
  const shown = names.slice(0, 3);
  const rest = count - shown.length;
  if (shown.length === 0) return tn("media.react.tipPeople", count, { emoji });
  if (rest > 0) return tr("media.react.tipMore", { names: shown.join(", "), n: rest, emoji });
  if (shown.length > 1) return tr("media.react.tipMany", { names: shown.slice(0, -1).join(", "), last: shown[shown.length - 1], emoji });
  return tr("media.react.tipOne", { name: shown[0], emoji });
}

/** Label of the button at the bottom of the popover. */
export function toggleLabel(emoji: string, mine: boolean): string {
  return tr(mine ? "media.react.removeEmoji" : "media.react.addEmoji", { emoji });
}
