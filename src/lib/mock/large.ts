// The large demo account for performance work. Open the dev server with ?demo&large=1.
// It adds 300 people, 2000 spaces and one space with 50000 messages to the normal demo data.
import type { RoomView } from "../types";
import { DIRECTORY, LINES, ME, NOW, presence, rooms, store } from "./core";
import { LARGE_MESSAGES, LARGE_PEOPLE, LARGE_ROOM_ID, LARGE_ROOMS, largeHistory, largePeople, largeRequested, largeRooms, plainMessage } from "./largeData";

/** Adds the large account to the demo data. Small rooms get three messages each. */
export function seedLarge() {
  const people = largePeople(LARGE_PEOPLE);
  DIRECTORY.push(...people);
  for (const p of people) presence.set(p.id, p.status);
  const me = { id: ME.id, name: ME.displayName };
  const extra = largeRooms(LARGE_ROOMS, people, NOW, ME.id);
  for (const room of extra) {
    const other = people[room.title.length % people.length];
    const author = room.isDirect ? { id: room.personId ?? ME.id, name: room.title } : { id: other.id, name: other.displayName };
    const end = new Date(room.lastActivity ?? NOW).getTime();
    const list = [2, 1, 0].map((k) => plainMessage("m-" + room.id + "-" + k, room.id, k === 1 ? me : author, LINES[(room.title.length + k) % LINES.length], end - k * 30 * 60_000, ME.id));
    store.set(room.id, list);
    room.lastMessage = list[2].text;
    room.lastAuthor = list[2].authorName;
  }
  const authors = [...people.slice(0, 12).map((p) => ({ id: p.id, name: p.displayName })), me];
  const big: RoomView = {
    ...extra[1], id: LARGE_ROOM_ID, title: "Large history", isDirect: false, teamId: null, teamName: null, folder: null, muted: false,
    lastActivity: new Date(NOW - 2 * 60_000).toISOString(), unreadCount: 12, mentionCount: 0, personId: null, personEmail: null,
    description: "A space with " + LARGE_MESSAGES + " messages for performance tests.",
  };
  const history = largeHistory(big.id, LARGE_MESSAGES, authors, LINES, NOW - 2 * 60_000, ME.id);
  store.set(big.id, history);
  big.lastMessage = history[history.length - 1].text;
  big.lastAuthor = history[history.length - 1].authorName;
  rooms.push(big, ...extra);
}

if (typeof location !== "undefined" && largeRequested(location.search)) seedLarge();
