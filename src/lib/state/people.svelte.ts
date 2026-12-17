// State of the directory search. The bridge can register a fallback that asks the DSS plugin.
import type { PersonView } from "../types";

type Fallback = (query: string) => Promise<PersonView[]>;
let fallback: Fallback | null = null;

/** Registers a search that runs when the REST results are empty. Pass null to remove it. */
export function registerPeopleFallback(fn: Fallback | null) {
  fallback = fn;
}

export function peopleFallback(): Fallback | null {
  return fallback;
}
