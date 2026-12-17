// Mock of the search commands for demo mode. Same shape as ../api/search.ts.
import type { FileHit, IndexStatus, SearchFilters, SearchHit } from "../types";
import type { SearchApi } from "../api/search";
import { rooms, store, FILES, delay, clone } from "./core";

let backfillOn = true;

const dayMs = (v: string | null) => {
  if (!v) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T00:00:00Z" : v);
  return Number.isNaN(t) ? null : t;
};

/** Same token rules as the Rust parser in crates/rustyex-core/src/store/search.rs. */
function parseQuery(input: string, base: SearchFilters): { text: string; f: SearchFilters } {
  const f = { ...base };
  const words = (input.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((w) => w.replace(/"/g, ""));
  const text: string[] = [];
  for (const w of words) {
    const i = w.indexOf(":");
    if (i < 0) { text.push(w); continue; }
    const key = w.slice(0, i).toLowerCase();
    const value = w.slice(i + 1).trim();
    if (key === "from") f.from = value || f.from;
    else if (key === "in") f.room = value || f.room;
    else if (key === "after" || key === "before") { if (dayMs(value) !== null) f[key] = value; }
    else if (key === "has" && /^files?$/i.test(value)) f.hasFile = true;
    else text.push(w);
  }
  return { text: text.join(" "), f };
}

const active = (f: SearchFilters) => !!(f.from || f.roomId || f.room || f.after || f.before || f.hasFile || f.mentionsMe);

const fileName = (url: string) => FILES[url]?.name ?? decodeURIComponent(url.split("/").pop() ?? "file");

export const searchMock: SearchApi = {
  search: async (query, filters) => {
    const { text, f } = parseQuery(query, filters);
    const q = text.trim().toLowerCase();
    const hits: SearchHit[] = [];
    if (!q && !active(f)) return hits;
    const after = dayMs(f.after);
    const before = dayMs(f.before);
    for (const room of rooms) {
      if (f.roomId && room.id !== f.roomId) continue;
      if (f.room && !room.title.toLowerCase().includes(f.room.toLowerCase())) continue;
      for (const m of store.get(room.id) ?? []) {
        if (f.from) {
          const who = f.from.toLowerCase();
          const mine = who === "me" && m.isMine;
          if (!mine && !m.authorName.toLowerCase().includes(who)) continue;
        }
        const t = Date.parse(m.created);
        if (after !== null && t < after) continue;
        if (before !== null && t >= before) continue;
        if (f.hasFile && m.files.length === 0) continue;
        if (f.mentionsMe && !m.mentionsMe) continue;
        const i = q ? m.text.toLowerCase().indexOf(q) : 0;
        if (i < 0) continue;
        const from = Math.max(0, i - 40);
        const snippet = q
          ? (from > 0 ? "..." : "") + m.text.slice(from, i + q.length + 60).replace(/\n/g, " ")
          : m.text.replace(/\n/g, " ").slice(0, 140);
        hits.push({ message: clone(m), roomTitle: room.title, snippet });
      }
    }
    hits.sort((a, b) => b.message.created.localeCompare(a.message.created));
    return delay(hits.slice(0, 50), 200);
  },
  searchFiles: async (query, roomId = null) => {
    const q = query.trim().toLowerCase();
    const out: FileHit[] = [];
    for (const room of rooms) {
      if (roomId && room.id !== roomId) continue;
      for (const m of store.get(room.id) ?? []) {
        for (const url of m.files) {
          const info = FILES[url];
          const name = fileName(url);
          if (q && !name.toLowerCase().includes(q)) continue;
          out.push({ url, name, size: info?.size ?? null, mimeType: info?.mimeType ?? null, roomId: room.id, roomTitle: room.title, messageId: m.id, created: m.created });
        }
      }
    }
    out.sort((a, b) => b.created.localeCompare(a.created));
    return delay(out.slice(0, 50), 200);
  },
  indexStatus: async () => {
    let messages = 0;
    let oldest: string | null = null;
    let filesTotal = 0;
    for (const room of rooms) {
      for (const m of store.get(room.id) ?? []) {
        messages++;
        filesTotal += m.files.length;
        if (!oldest || m.created < oldest) oldest = m.created;
      }
    }
    const status: IndexStatus = { messages, oldest, roomsTotal: rooms.length, roomsDone: Math.floor(rooms.length / 2), filesTotal, filesNamed: filesTotal, enabled: backfillOn, running: backfillOn };
    return delay(status, 80);
  },
  setBackfill: async (enabled) => { backfillOn = enabled; },
  mentions: async () => {
    const hits: SearchHit[] = [];
    for (const room of rooms) {
      for (const m of store.get(room.id) ?? []) {
        if (m.mentionsMe) hits.push({ message: clone(m), roomTitle: room.title, snippet: m.text.replace(/\n/g, " ").slice(0, 140) });
      }
    }
    hits.sort((a, b) => b.message.created.localeCompare(a.message.created));
    return delay(hits.slice(0, 50), 200);
  },
};

