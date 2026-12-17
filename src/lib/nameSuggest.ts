// Name suggestion after a greeting in a direct space. Pure logic.

const GREETING = /^(hi|hello|hallo) (\S*)$/i;
const NAME = /^\p{L}[\p{L}'-]*$/u;

/** First name of a display name. Handles "Last, First". Returns null when it does not look like a name. */
export function firstName(displayName: string): string | null {
  const name = displayName.trim();
  const part = name.includes(",") ? name.split(",")[1].trim() : name;
  const first = part.split(/\s+/)[0] ?? "";
  return NAME.test(first) ? first : null;
}

/** The rest of the first name to insert, or null for no suggestion.
 *  The text must be a greeting at the start, a space, and at most the start of the name. */
export function suggestName(text: string, displayName: string): string | null {
  const m = GREETING.exec(text);
  if (!m) return null;
  const first = firstName(displayName);
  if (!first) return null;
  const typed = m[2];
  if (typed.length >= first.length) return null;
  if (!first.toLowerCase().startsWith(typed.toLowerCase())) return null;
  return first.slice(typed.length);
}
