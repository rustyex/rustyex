// Directory search for the search panel and the palette. Debounced 250 ms, from 2 characters.
// After a rate limit the debounce grows to 600 ms until a search works again.
import { api } from "./api";
import { app, setPresence } from "./state.svelte";
import { peopleFallback } from "./state/people.svelte";
import type { PersonView } from "./types";

export const PEOPLE_MIN_CHARS = 2;
export const PEOPLE_EMPTY_TEXT = "No person found. Try the email address.";
const DEBOUNCE_MS = 250;
const DEBOUNCE_SLOW_MS = 600;

function isRateLimit(e: unknown) {
  return /429|rate.?limit/i.test(String(e));
}

export function createPeopleSearch() {
  const s = $state({ results: [] as PersonView[], busy: false, slow: false });
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function set(query: string) {
    clearTimeout(timer);
    const q = query.trim();
    const mine = ++seq;
    if (q.length < PEOPLE_MIN_CHARS) { s.results = []; s.busy = false; return; }
    s.busy = true;
    timer = setTimeout(async () => {
      try {
        let res = await api.searchPeople(q);
        if (mine !== seq) return;
        const extra = res.length === 0 ? peopleFallback() : null;
        if (extra) {
          try { res = await extra(q); } catch { /* The fallback is optional. */ }
          if (mine !== seq) return;
        }
        s.slow = false;
        s.results = res.filter((p) => p.id !== app.me?.id);
        setPresence(res.map((p) => ({ id: p.id, status: p.status })));
      } catch (e) {
        if (mine !== seq) return;
        if (isRateLimit(e)) s.slow = true;
        s.results = [];
      } finally {
        if (mine === seq) s.busy = false;
      }
    }, s.slow ? DEBOUNCE_SLOW_MS : DEBOUNCE_MS);
  }

  return {
    get results() { return s.results; },
    get busy() { return s.busy; },
    set,
    clear() { set(""); },
  };
}
