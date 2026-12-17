// Shared fake data and helpers of the mock. The area files in this folder build on it.
import type { FileInfo, MeetingView, MemberView, MeView, MessageView, PersonProfile, PersonView, ReplyAuthor, RoomView, Settings, ThreadView, CoreEvent } from "../types";
import { plainText } from "../util";
import { DEMO_NOTES, DEMO_PDF } from "./demoFiles";


export const ME: MeView = { id: "u-me", displayName: "Alex Morgan", email: "alex.morgan@example.com", avatar: null };

export const PEOPLE: PersonView[] = [
  { id: "u-1", displayName: "Priya Nair", email: "priya.nair@example.com", avatar: null, status: "active" },
  { id: "u-2", displayName: "Jonas Weber", email: "jonas.weber@example.com", avatar: null, status: "meeting" },
  { id: "u-3", displayName: "Mei Tanaka", email: "mei.tanaka@example.com", avatar: null, status: "inactive" },
  { id: "u-4", displayName: "Carlos Ruiz", email: "carlos.ruiz@example.com", avatar: null, status: "DoNotDisturb" },
  { id: "u-5", displayName: "Sofia Rossi", email: "sofia.rossi@example.com", avatar: null, status: "active" },
  { id: "u-6", displayName: "Liam O'Connor", email: "liam.oconnor@example.com", avatar: null, status: "OutOfOffice" },
  { id: "u-7", displayName: "Hannah Becker", email: "hannah.becker@example.com", avatar: null, status: "call" },
  { id: "u-8", displayName: "Omar Haddad", email: "omar.haddad@example.com", avatar: null, status: "presenting" },
];

/** People in the organization that the user has no space with. Directory search finds them. */
export const DIRECTORY_EXTRA: PersonView[] = [
  { id: "u-9", displayName: "Anna Schmidt", email: "anna.schmidt@example.com", avatar: null, status: "active" },
  { id: "u-10", displayName: "Daniel Park", email: "daniel.park@example.com", avatar: null, status: "inactive" },
  { id: "u-11", displayName: "Priyanka Rao", email: "priyanka.rao@example.com", avatar: null, status: "active" },
  { id: "u-12", displayName: "Tom Becker", email: "tom.becker@example.com", avatar: null, status: "meeting" },
  { id: "u-13", displayName: "Marta Kowalska", email: "marta.kowalska@example.com", avatar: null, status: "OutOfOffice" },
  { id: "u-14", displayName: "Samuel Adeyemi", email: "samuel.adeyemi@example.com", avatar: null, status: null },
];
export const DIRECTORY: PersonView[] = [...PEOPLE, ...DIRECTORY_EXTRA];

/** Profile fields that the mock directory returns. */
export const PROFILE_EXTRA: Record<string, Pick<PersonProfile, "title" | "department" | "phoneNumbers" | "lastActivity">> = {
  "u-1": { title: "Staff engineer", department: "Platform", phoneNumbers: [{ kind: "work", value: "+49 711 555 0101" }, { kind: "mobile", value: "+49 170 555 0101" }], lastActivity: new Date(Date.now() - 4 * 60_000).toISOString() },
  "u-2": { title: "Engineering manager", department: "Platform", phoneNumbers: [{ kind: "work", value: "+49 711 555 0102" }], lastActivity: new Date(Date.now() - 26 * 60_000).toISOString() },
  "u-3": { title: "Mobile developer", department: "Mobile", phoneNumbers: [], lastActivity: new Date(Date.now() - 3 * 3_600_000).toISOString() },
};

export const presence = new Map<string, string | null>(DIRECTORY.map((p) => [p.id, p.status]));
export const ME_STATUS = "active";

export const LINES = [
  "Morning all. The deploy for **v2.14** is going out at 11:00.",
  "Can someone review my PR? It is a small change in the retry logic.",
  "I saw the same timeout in staging yesterday. Logs are in the usual place.",
  "Let's move the sync to Thursday. Does that work for everyone?",
  "Here is the plan:\n\n1. Freeze the schema\n2. Run the migration on staging\n3. Verify the dashboards",
  "\x60cargo test --workspace\x60 is green on my machine.",
  "Thanks, that fixed it.",
  "Did anyone look at the latency graph? The p95 went up after lunch.",
  "I'll write up the notes and share them after the call.",
  "> We should not block the release on this.\n\nAgreed. Let's track it as a follow up.",
  "Quick question about the onboarding doc. Is the VPN step still needed?",
  "Looks good to me. Ship it.",
  "Reminder: the retro is at 15:00. Please add your points to the board.",
  "Found it. It was a missing index on the \x60events\x60 table.",
  "See [the design doc](https://example.com/design) for the full background.",
  "Lunch at the usual place?",
  "I pushed a fix. Can you pull and try again?",
  "The customer confirmed the issue is gone on their side.",
];

export const MENTION_LINES = [
  "please take a look at the rollout checklist before Thursday.",
  "can you confirm the numbers in the Q3 report?",
  "you own the follow up from yesterday's incident, right?",
  "do you have time for a quick call about the release?",
];

export const ROOM_DEFS: Omit<RoomView, "lastActivity" | "unreadCount" | "lastMessage" | "lastAuthor" | "mentionCount" | "isLocked" | "description" | "threadUnread" | "personId" | "personEmail" | "creatorId">[] = [
  { id: "r-1", title: "Platform team", isDirect: false, teamId: "t-1", teamName: "Platform", pinned: true, muted: false, folder: null, avatar: null },
  { id: "r-2", title: "Priya Nair", isDirect: true, teamId: null, teamName: null, pinned: true, muted: false, folder: null, avatar: null },
  { id: "r-3", title: "Platform incidents", isDirect: false, teamId: "t-1", teamName: "Platform", pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-4", title: "Platform design reviews", isDirect: false, teamId: "t-1", teamName: "Platform", pinned: false, muted: true, folder: null, avatar: null },
  { id: "r-5", title: "Mobile releases", isDirect: false, teamId: "t-2", teamName: "Mobile", pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-6", title: "Mobile QA", isDirect: false, teamId: "t-2", teamName: "Mobile", pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-7", title: "Jonas Weber", isDirect: true, teamId: null, teamName: null, pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-8", title: "Mei Tanaka", isDirect: true, teamId: null, teamName: null, pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-9", title: "Carlos Ruiz", isDirect: true, teamId: null, teamName: null, pinned: false, muted: true, folder: null, avatar: null },
  { id: "r-10", title: "Customer Acme rollout", isDirect: false, teamId: null, teamName: null, pinned: false, muted: false, folder: "Customers", avatar: null },
  { id: "r-11", title: "Customer Globex support", isDirect: false, teamId: null, teamName: null, pinned: false, muted: false, folder: "Customers", avatar: null },
  { id: "r-12", title: "Book club", isDirect: false, teamId: null, teamName: null, pinned: false, muted: true, folder: null, avatar: null },
  { id: "r-13", title: "Office Berlin", isDirect: false, teamId: null, teamName: null, pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-14", title: "Lunch crew", isDirect: false, teamId: null, teamName: null, pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-15", title: "Design", isDirect: false, teamId: "t-3", teamName: "Design", pinned: false, muted: false, folder: null, avatar: null },
  { id: "r-16", title: "Design crits", isDirect: false, teamId: "t-3", teamName: "Design", pinned: false, muted: false, folder: null, avatar: null },
];

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function svgDataUrl(label: string, hue: number): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="hsl(' + hue + ',70%,60%)"/><stop offset="1" stop-color="hsl(' + ((hue + 60) % 360) + ',70%,40%)"/></linearGradient></defs>' +
    '<rect width="640" height="400" fill="url(#g)"/><text x="320" y="210" font-family="sans-serif" font-size="36" fill="white" text-anchor="middle">' + label + "</text></svg>";
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

export const DESCRIPTIONS: Record<string, string> = {
  "r-1": "Daily coordination for the platform team. Post blockers here, put long discussions in a thread.",
  "r-5": "Release trains, store reviews and rollout status for the mobile apps.",
  "r-10": "Everything about the Acme rollout in one place.",
};

export const NOW = Date.now();
export const ids = { n: 1000 };
export const rooms: RoomView[] = ROOM_DEFS.map((d, i) => ({
  ...d,
  lastActivity: new Date(NOW - (i * 47 + 5) * 60_000).toISOString(),
  unreadCount: [0, 2, 0, 5, 1, 0, 0, 3, 0, 0, 7, 0, 0, 0][i] ?? 0,
  lastMessage: null,
  lastAuthor: null,
  mentionCount: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0][i] ?? 0,
  isLocked: i === 3,
  description: DESCRIPTIONS[d.id] ?? null,
  threadUnread: 0,
  personId: d.isDirect ? (PEOPLE.find((p) => p.displayName === d.title)?.id ?? null) : null,
  personEmail: d.isDirect ? (PEOPLE.find((p) => p.displayName === d.title)?.email ?? null) : null,
  creatorId: d.id === "r-1" ? ME.id : d.id === "r-5" ? "u-5" : "u-1",
}));

/** Thread fields of a message without replies. */
export const NO_THREAD = { threadUnread: 0, lastReplyAt: null, lastReplyAuthor: null, lastReplyPreview: null, replyAuthors: [] as ReplyAuthor[], parentAuthor: null, parentPreview: null };

export const store = new Map<string, MessageView[]>(); // top level messages, oldest first
export const threads = new Map<string, MessageView[]>();
/** Number of new replies per thread parent. A thread without entry is read. */
export const threadNew = new Map<string, number>();
export const FILES: Record<string, FileInfo> = {
  "https://files.example.com/v1/contents/q3-report.pdf": { url: "https://files.example.com/v1/contents/q3-report.pdf", name: "q3-report.pdf", size: DEMO_PDF.length, mimeType: "application/pdf" },
  "https://files.example.com/v1/contents/architecture.png": { url: "https://files.example.com/v1/contents/architecture.png", name: "architecture.png", size: 213_980, mimeType: "image/png" },
  "https://files.example.com/v1/contents/latency-p95.png": { url: "https://files.example.com/v1/contents/latency-p95.png", name: "latency-p95.png", size: 98_220, mimeType: "image/png" },
  "https://files.example.com/v1/contents/notes.txt": { url: "https://files.example.com/v1/contents/notes.txt", name: "meeting-notes.txt", size: DEMO_NOTES.length, mimeType: "text/plain" },
  "https://files.example.com/v1/contents/Voice%20clip%202026-12-17.wav": { url: "https://files.example.com/v1/contents/Voice%20clip%202026-12-17.wav", name: "Voice clip 2026-12-17.wav", size: 96_044, mimeType: "audio/wav" },
};
export const FILE_URLS = Object.keys(FILES);

export function authorsFor(room: RoomView) {
  if (room.isDirect) return [{ id: room.personId ?? "u-d-" + room.id, name: room.title }, { id: ME.id, name: ME.displayName }];
  return [...PEOPLE.slice(0, 4).map((p) => ({ id: p.id, name: p.displayName })), { id: ME.id, name: ME.displayName }];
}

export const mentionHtml = (id: string, name: string, rest: string) =>
  '<p><spark-mention data-object-type="person" data-object-id="' + id + '">' + name + "</spark-mention> " + rest + "</p>";

export function seedRoom(room: RoomView) {
  const r = rng(room.id.split("-")[1] ? Number(room.id.split("-")[1]) * 7919 : 1);
  const list: MessageView[] = [];
  const authors = authorsFor(room);
  // Build from the newest message backwards so that no message lies in the future.
  let t = new Date(room.lastActivity ?? NOW).getTime();
  for (let i = 89; i >= 0; i--) {
    const a = authors[Math.floor(r() * authors.length)];
    const burst = r() < 0.4;
    const when = t;
    t -= burst ? 40_000 : 20 * 60_000 + r() * 90 * 60_000;
    const id = "m-" + room.id + "-" + i;
    const fileRoll = r();
    const files = fileRoll < 0.03 ? [FILE_URLS[0]] : fileRoll < 0.06 ? [FILE_URLS[1]] : fileRoll < 0.08 ? [FILE_URLS[2]] : fileRoll < 0.09 ? [FILE_URLS[3]] : [];
    const replies = r() < 0.1 ? 1 + Math.floor(r() * 4) : 0;
    const mentionMe = a.id !== ME.id && !room.isDirect && r() < 0.02;
    const text = mentionMe ? ME.displayName + " " + MENTION_LINES[Math.floor(r() * MENTION_LINES.length)] : LINES[Math.floor(r() * LINES.length)];
    const msg: MessageView = {
      id, roomId: room.id, parentId: null, authorId: a.id, authorName: a.name, authorAvatar: null,
      text, html: mentionMe ? mentionHtml(ME.id, ME.displayName, text.slice(ME.displayName.length + 1)) : null, files,
      created: new Date(when).toISOString(), edited: r() < 0.05, isMine: a.id === ME.id, replyCount: replies, mentionsMe: mentionMe, ...NO_THREAD,
    };
    list.unshift(msg);
    if (replies) {
      const rs: MessageView[] = [];
      for (let k = 0; k < replies; k++) {
        const ra = authors[Math.floor(r() * authors.length)];
        rs.push({
          id: id + "-r" + k, roomId: room.id, parentId: id, authorId: ra.id, authorName: ra.name, authorAvatar: null,
          text: LINES[Math.floor(r() * LINES.length)], html: null, files: [], created: new Date(when + (k + 1) * 60_000).toISOString(),
          edited: false, isMine: ra.id === ME.id, replyCount: 0, mentionsMe: false, ...NO_THREAD,
        });
      }
      threads.set(id, rs);
    }
  }
  store.set(room.id, list);
  const last = list[list.length - 1];
  room.lastMessage = last.text.replace(/\s+/g, " ").slice(0, 140);
  room.lastAuthor = last.authorName;
}
for (const r of rooms) seedRoom(r);

export const REPLY_LINES = [
  "Agreed, that matches what I saw.",
  "I can take this one.",
  "Let me check the logs and get back to you.",
  "Done. The fix is merged.",
  "Can we add a test for that?",
  "Good catch, thanks for flagging it.",
  "Not sure yet. I will look at it after the stand-up.",
  "Works on my side now.",
];

/** Adds a thread to the message at `fromEnd` of a room. `fresh` is the number of new replies. */
export function forceThread(roomId: string, fromEnd: number, replyCount: number, fresh: number) {
  const room = rooms.find((x) => x.id === roomId);
  const list = store.get(roomId);
  const parent = list?.[list.length - 1 - fromEnd];
  if (!room || !list || !parent) return;
  const pool = authorsFor(room);
  const rs: MessageView[] = [];
  const base = new Date(parent.created).getTime();
  for (let k = 0; k < replyCount; k++) {
    const ra = pool[(k + 1) % pool.length];
    const at = Math.min(base + (k + 1) * 4 * 60_000, NOW - 20_000 * (replyCount - k));
    rs.push({
      id: parent.id + "-f" + k, roomId, parentId: parent.id, authorId: ra.id, authorName: ra.name, authorAvatar: null,
      text: REPLY_LINES[(k + fromEnd) % REPLY_LINES.length], html: null, files: [], created: new Date(at).toISOString(),
      edited: false, isMine: ra.id === ME.id, replyCount: 0, mentionsMe: false, ...NO_THREAD,
    });
  }
  threads.set(parent.id, rs);
  parent.replyCount = rs.length;
  if (fresh > 0) threadNew.set(parent.id, Math.min(fresh, rs.filter((x) => !x.isMine).length) || 1);
}
forceThread("r-1", 3, 3, 2);
forceThread("r-1", 9, 2, 0);
forceThread("r-2", 2, 2, 1);
forceThread("r-3", 4, 4, 3);
forceThread("r-5", 5, 2, 0);
forceThread("r-7", 6, 3, 0);

/** A message with a PDF, a text file and an image, so the file viewer has a demo with several files. */
function addFileDemo(roomId: string) {
  const list = store.get(roomId);
  if (!list || list.length < 2) return;
  const before = new Date(list[list.length - 2].created).getTime();
  const after = new Date(list[list.length - 1].created).getTime();
  const p = PEOPLE[0];
  list.splice(list.length - 1, 0, {
    id: "m-" + roomId + "-files", roomId, parentId: null, authorId: p.id, authorName: p.displayName, authorAvatar: null,
    text: "Here are the Q3 report, the meeting notes and the architecture sketch.", html: null,
    files: [FILE_URLS[0], FILE_URLS[3], FILE_URLS[1]],
    created: new Date(Math.round((before + after) / 2)).toISOString(), edited: false, isMine: false, replyCount: 0, mentionsMe: false, ...NO_THREAD,
  });
}
addFileDemo("r-1");

/** A message with a voice clip, so the inline player has a demo. */
function addVoiceDemo(roomId: string) {
  const list = store.get(roomId);
  if (!list || list.length < 3) return;
  const before = new Date(list[list.length - 3].created).getTime();
  const after = new Date(list[list.length - 2].created).getTime();
  const p = PEOPLE[1];
  list.splice(list.length - 2, 0, {
    id: "m-" + roomId + "-voice", roomId, parentId: null, authorId: p.id, authorName: p.displayName, authorAvatar: null,
    text: "", html: null,
    files: [FILE_URLS[4]],
    created: new Date(Math.round((before + after) / 2)).toISOString(), edited: false, isMine: false, replyCount: 0, mentionsMe: false, ...NO_THREAD,
  });
}
addVoiceDemo("r-1");

export const plain = plainText;

/** A copy of the message with the thread fields (parents) or parent fields (replies) filled in. */
export function withThread(m: MessageView): MessageView {
  if (m.parentId) {
    const p = findMessage(m.parentId);
    return { ...m, parentAuthor: p?.authorName ?? null, parentPreview: p ? plain(p.text) : null };
  }
  const rs = threads.get(m.id);
  if (!rs?.length) return { ...m };
  const last = rs[rs.length - 1];
  const authors: MessageView["replyAuthors"] = [];
  for (const r of [...rs].reverse()) {
    if (authors.length < 3 && !authors.some((a) => a.id === r.authorId)) authors.push({ id: r.authorId, name: r.authorName, avatar: r.authorAvatar });
  }
  return {
    ...m, replyCount: rs.length, threadUnread: threadNew.get(m.id) ?? 0, lastReplyAt: last.created,
    lastReplyAuthor: last.authorName, lastReplyPreview: plain(last.text), replyAuthors: authors,
  };
}

export const view = (m: MessageView): MessageView => clone(withThread(m));

/** The timeline of a room, oldest first. With `withReplies` the replies of the room are part of it. */
export function timelineOf(roomId: string, withReplies: boolean): MessageView[] {
  const top = store.get(roomId) ?? [];
  if (!withReplies) return top;
  const replies = top.flatMap((p) => threads.get(p.id) ?? []);
  return [...top, ...replies].sort((a, b) => a.created.localeCompare(b.created));
}

export function roomThreadUnread(roomId: string): number {
  return (store.get(roomId) ?? []).reduce((n, p) => n + (threadNew.get(p.id) ?? 0), 0);
}

export const members = new Map<string, MemberView[]>();
export function membersOf(room: RoomView): MemberView[] {
  let list = members.get(room.id);
  if (!list) {
    const base = room.isDirect ? [{ id: room.personId ?? "u-d-" + room.id, displayName: room.title, email: room.title.toLowerCase().replace(/[^a-z]+/g, ".") + "@example.com" }] : PEOPLE.slice(0, 5).map((p) => ({ id: p.id, displayName: p.displayName, email: p.email as string }));
    list = [
      { membershipId: "mb-" + room.id + "-me", personId: ME.id, displayName: ME.displayName, email: ME.email, avatar: null, isModerator: !room.isDirect && room.id !== "r-5", status: ME_STATUS },
      ...base.map((p, i) => ({ membershipId: "mb-" + room.id + "-" + p.id, personId: p.id, displayName: p.displayName, email: p.email, avatar: null, isModerator: !room.isDirect && i === 0, status: presence.get(p.id) ?? null })),
    ];
    members.set(room.id, list);
  }
  return list;
}

export const meetings: MeetingView[] = [];
{
  const base = new Date();
  base.setSeconds(0, 0);
  const at = (dayOffset: number, h: number, m: number, mins: number) => {
    const s = new Date(base);
    s.setDate(s.getDate() + dayOffset);
    s.setHours(h, m, 0, 0);
    return { start: s.toISOString(), end: new Date(s.getTime() + mins * 60_000).toISOString() };
  };
  const nowStart = new Date(NOW - 15 * 60_000);
  meetings.push({ id: "mt-0", title: "Platform stand-up", start: nowStart.toISOString(), end: new Date(nowStart.getTime() + 30 * 60_000).toISOString(), webLink: "https://example.webex.com/meet/platform", hostDisplayName: "Priya Nair", meetingNumber: "2551 234 567", roomId: "r-1" });
  const defs: [number, number, number, number, string, string, string | null][] = [
    [0, 15, 0, 45, "Design review: onboarding", "Jonas Weber", "r-4"],
    [0, 17, 30, 30, "1:1 with Priya", "Priya Nair", "r-2"],
    [1, 9, 30, 60, "Sprint planning", "Liam O'Connor", "r-1"],
    [1, 14, 0, 30, "Customer call: Acme", "Sofia Rossi", "r-10"],
    [2, 11, 0, 90, "Quarterly roadmap workshop", "Carlos Ruiz", null],
    [4, 10, 0, 30, "Mobile release sync", "Mei Tanaka", "r-5"],
    [6, 16, 0, 60, "Retro", "Alex Morgan", "r-1"],
  ];
  defs.forEach(([d, h, m, len, title, host, roomId], i) => {
    const { start, end } = at(d, h, m, len);
    if (new Date(end).getTime() < NOW - 3_600_000) return;
    meetings.push({ id: "mt-" + (i + 1), title, start, end, webLink: "https://example.webex.com/meet/" + title.toLowerCase().replace(/[^a-z]+/g, "-"), hostDisplayName: host, meetingNumber: "2550 " + (100 + i * 37) + " 000", roomId });
  });
  meetings.sort((a, b) => a.start.localeCompare(b.start));
}

const DEFAULT_SETTINGS: Settings = { theme: "system", palette: "copper", density: "comfortable", sendOnEnter: true, oauthClientId: null, oauthClientSecret: null, bridge: true, notifications: true, inAppCalls: true, showThreadReplies: false, groupMinutes: 5, undoSendSeconds: 5, keepRunning: true, roomSort: "activity", roomOrder: [], windowVibrancy: false, systemAccent: false, reduceTransparency: false, timeFormat: "system", micDeviceId: null, cameraDeviceId: null, speakerDeviceId: null, fontSize: 14, zoom: 1 };
// Open the dev server with ?demo to skip the login screen.
export const state = { loggedIn: typeof location !== "undefined" && new URLSearchParams(location.search).has("demo"), settings: { ...DEFAULT_SETTINGS } };
export const listeners = new Set<(e: CoreEvent) => void>();
export const emit = (e: CoreEvent) => listeners.forEach((l) => l(e));
export const delay = <T>(v: T, ms = 120) => new Promise<T>((res) => setTimeout(() => res(v), ms));
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function findMessage(id: string): MessageView | undefined {
  for (const list of store.values()) {
    const m = list.find((x) => x.id === id);
    if (m) return m;
  }
  for (const list of threads.values()) {
    const m = list.find((x) => x.id === id);
    if (m) return m;
  }
  return undefined;
}

export function mockMessage(roomId: string, parentId: string | null, text: string, files: string[]): MessageView {
  const html = text.includes("<@personId:")
    ? "<p>" + text.replace(/<@personId:([^|>]+)\|([^>]*)>/g, (_m, id: string, name: string) => '<spark-mention data-object-type="person" data-object-id="' + id + '">' + name + "</spark-mention>") + "</p>"
    : null;
  return {
    id: "m-new-" + ids.n++, roomId, parentId, authorId: ME.id, authorName: ME.displayName, authorAvatar: null,
    text: text.replace(/<@personId:[^|>]+\|([^>]*)>/g, "$1"), html, files, created: new Date().toISOString(), edited: false, isMine: true, replyCount: 0, mentionsMe: false, ...NO_THREAD,
  };
}

export function pushMessage(msg: MessageView) {
  if (msg.parentId) {
    const list = threads.get(msg.parentId) ?? [];
    list.push(msg);
    threads.set(msg.parentId, list);
    const parent = (store.get(msg.roomId) ?? []).find((m) => m.id === msg.parentId);
    if (parent) parent.replyCount = list.length;
  } else {
    store.get(msg.roomId)?.push(msg);
    const room = rooms.find((r) => r.id === msg.roomId);
    if (room) { room.lastActivity = msg.created; room.lastMessage = msg.text.slice(0, 140); room.lastAuthor = msg.authorName; }
  }
}


/** Tells the UI that the thread card of the parent of a new reply changed. */
export function announceReply(msg: MessageView) {
  const parent = msg.parentId ? findMessage(msg.parentId) : undefined;
  if (!parent) return;
  setTimeout(() => emit({ kind: "messageUpdated", message: view(parent) }), 120);
}

export const previewStore = new Map<string, string>();
