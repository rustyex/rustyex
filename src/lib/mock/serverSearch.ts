// Mock of Search all of Webex for demo mode. It returns the local matches and one older message
// that the cache does not hold yet. That message joins the demo history, so a click can open it.
import type { SearchHit } from "../types";
import { PEOPLE, clone, delay, mockMessage, rooms, store } from "./core";
import { searchMock } from "./search";

const ARCHIVE_ROOM = "r-3";
const YEAR_MS = 365 * 24 * 3_600_000;

function archived(query: string): SearchHit | null {
  const room = rooms.find((r) => r.id === ARCHIVE_ROOM);
  const list = store.get(ARCHIVE_ROOM);
  if (!room || !list) return null;
  const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "q";
  const id = "m-srv-" + slug;
  let msg = list.find((m) => m.id === id);
  if (!msg) {
    const author = PEOPLE[0];
    msg = {
      ...mockMessage(ARCHIVE_ROOM, null, "From last year. We talked about " + query + " in the incident review.", []),
      id,
      authorId: author.id,
      authorName: author.displayName,
      isMine: false,
      created: new Date(Date.now() - YEAR_MS).toISOString(),
    };
    list.unshift(msg);
  }
  return { message: clone(msg), roomTitle: room.title, snippet: msg.text };
}

export async function demoServerSearch(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const local = await searchMock.search(q, { from: null, roomId: null, room: null, after: null, before: null, hasFile: false, mentionsMe: false });
  const extra = archived(q);
  return delay(extra ? [...local, extra] : local, 400);
}
