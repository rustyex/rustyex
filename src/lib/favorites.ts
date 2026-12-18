// Pure helpers for the Favorites section of the room list.

/** Splits a list into the starred items and the rest. Both keep their order. */
export function favoriteSplit<T extends { id: string }>(list: T[], fav: ReadonlySet<string>): { fav: T[]; rest: T[] } {
  const out = { fav: [] as T[], rest: [] as T[] };
  for (const x of list) (fav.has(x.id) ? out.fav : out.rest).push(x);
  return out;
}
