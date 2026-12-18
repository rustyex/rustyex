// Pure generators of the large demo account. ./large.ts adds their output to the demo data.
// This file imports no demo state, so unit tests can load it.
import type { MessageView, PersonView, RoomView } from "../types";

export const LARGE_PEOPLE = 300;
export const LARGE_ROOMS = 2000;
export const LARGE_MESSAGES = 50_000;
/** The id of the space with the long history. */
export const LARGE_ROOM_ID = "r-large-history";

const FIRST = ["Ada", "Ben", "Chen", "Dana", "Emil", "Fatma", "Gus", "Hana", "Ivan", "Jade", "Kofi", "Lena", "Mats", "Nora", "Oskar", "Pia", "Quinn", "Rosa", "Sven", "Tara"];
const LAST = ["Abe", "Brandt", "Costa", "Dahl", "Eze", "Fischer", "Gomez", "Holm", "Ito", "Jensen", "Kraus", "Lind", "Moreau", "Novak", "Okafor"];
const TOPICS = ["Release", "Support", "Billing", "Infra", "Hiring", "Data", "Security", "Docs", "Sales", "Ops", "QA", "Research", "Events", "Legal", "Finance"];
const STATUSES = ["active", "inactive", "meeting", "DoNotDisturb", "call", null];
const NO_THREAD = { threadUnread: 0, lastReplyAt: null, lastReplyAuthor: null, lastReplyPreview: null, replyAuthors: [], parentAuthor: null, parentPreview: null };

/** A small seeded random generator. The same seed gives the same data. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** True when the page runs in demo mode with the large account. */
export function largeRequested(search: string): boolean {
  const q = new URLSearchParams(search);
  return q.has("demo") && q.get("large") === "1";
}

/** Fake people with unique ids and names. */
export function largePeople(count: number): PersonView[] {
  const out: PersonView[] = [];
  for (let i = 0; i < count; i++) {
    const first = FIRST[i % FIRST.length];
    const last = LAST[Math.floor(i / FIRST.length) % LAST.length];
    const n = Math.floor(i / (FIRST.length * LAST.length));
    const name = first + " " + last + (n ? " " + (n + 1) : "");
    out.push({ id: "u-l-" + i, displayName: name, email: name.toLowerCase().replace(/[^a-z0-9]+/g, ".") + "@example.com", avatar: null, status: STATUSES[i % STATUSES.length] });
  }
  return out;
}

/**
 * Fake rooms, newest first. One in six is a direct space with one of the people.
 * About half of the group spaces belong to one of 60 teams, and a few sit in folders.
 */
export function largeRooms(count: number, people: PersonView[], now: number, meId: string, seed = 42): RoomView[] {
  const r = rng(seed);
  const out: RoomView[] = [];
  let direct = 0;
  for (let i = 0; i < count; i++) {
    const isDirect = i % 6 === 0 && direct < people.length;
    const p = isDirect ? people[direct++] : null;
    const team = !isDirect && r() < 0.5 ? Math.floor(r() * 60) : null;
    const topic = TOPICS[i % TOPICS.length];
    const title = p ? p.displayName : topic + " " + (team !== null ? "team " + (team + 1) + " " : "") + "room " + (i + 1);
    const unread = r() < 0.08 ? 1 + Math.floor(r() * 30) : 0;
    out.push({
      id: "r-l-" + i, title, isDirect, teamId: team !== null ? "t-l-" + team : null, teamName: team !== null ? TOPICS[team % TOPICS.length] + " team " + (team + 1) : null,
      pinned: false, muted: r() < 0.05, folder: !isDirect && r() < 0.03 ? "Large folder " + (1 + Math.floor(r() * 4)) : null, avatar: null,
      lastActivity: new Date(now - (i * 13 + 60) * 60_000).toISOString(), unreadCount: unread, lastMessage: null, lastAuthor: null,
      mentionCount: unread && r() < 0.1 ? 1 : 0, isLocked: false, description: null, threadUnread: 0,
      personId: p?.id ?? null, personEmail: p?.email ?? null, creatorId: meId,
    });
  }
  return out;
}

export interface Author { id: string; name: string }

/** A plain top level message without thread data. */
export function plainMessage(id: string, roomId: string, author: Author, text: string, created: number, meId: string): MessageView {
  return {
    id, roomId, parentId: null, authorId: author.id, authorName: author.name, authorAvatar: null, text, html: null, files: [],
    created: new Date(created).toISOString(), edited: false, isMine: author.id === meId, replyCount: 0, mentionsMe: false, ...NO_THREAD, replyAuthors: [],
  };
}

/** A history of `count` messages, oldest first. The newest message is at `end`. */
export function largeHistory(roomId: string, count: number, authors: Author[], lines: string[], end: number, meId: string, seed = 7): MessageView[] {
  const r = rng(seed);
  const out: MessageView[] = new Array(count);
  let t = end;
  for (let i = count - 1; i >= 0; i--) {
    const a = authors[Math.floor(r() * authors.length)];
    out[i] = plainMessage("m-" + roomId + "-" + i, roomId, a, lines[Math.floor(r() * lines.length)] + " #" + (i + 1), t, meId);
    t -= r() < 0.5 ? 45_000 : 10 * 60_000 + Math.floor(r() * 50 * 60_000);
  }
  return out;
}
