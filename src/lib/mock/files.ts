// Mock of the files commands for demo mode. Same shape as ../api/files.ts.
import type { FilesApi } from "../api/files";
import type { FileHit } from "../types";
import { svgDataUrl, store, rooms, FILES, delay, clone, previewStore } from "./core";

/** ?demo&scan=1 makes every file answer "still scanning" on its first two lookups. */
const scanDemo = typeof location !== "undefined" && new URLSearchParams(location.search).has("scan");
const scanSeen = new Map<string, number>();
function scanGate(url: string) {
  if (!scanDemo) return;
  const n = (scanSeen.get(url) ?? 0) + 1;
  scanSeen.set(url, n);
  if (n <= 2) throw "Webex is still scanning this file. Try again in a moment.";
}

export const filesMock: FilesApi = {
  roomFiles: async (roomId) => {
    const title = rooms.find((r) => r.id === roomId)?.title ?? "";
    const out: FileHit[] = [];
    for (const m of store.get(roomId) ?? []) {
      for (const url of m.files) {
        const info = FILES[url];
        const name = info?.name ?? decodeURIComponent(url.split("/").pop() ?? "file");
        out.push({ url, name, size: info?.size ?? null, mimeType: info?.mimeType ?? null, roomId, roomTitle: title, messageId: m.id, created: m.created });
      }
    }
    out.sort((a, b) => b.created.localeCompare(a.created));
    return delay(clone(out), 200);
  },
  fileInfo: async (url) => {
    const info = FILES[url];
    if (info) return delay(clone(info), 150);
    const name = decodeURIComponent(url.split("/").pop() ?? "file");
    return delay({ url, name, size: null, mimeType: null }, 150);
  },
  filePreview: async (url) => {
    scanGate(url);
    const stored = previewStore.get(url);
    if (stored) return stored;
    const info = FILES[url];
    if (!info?.mimeType?.startsWith("image/")) throw "Not an image.";
    return delay(svgDataUrl(info.name, url.length * 37 % 360), 250);
  },
  downloadFile: async (url) => {
    const name = FILES[url]?.name ?? "download";
    return delay("/Users/alex/Downloads/" + name, 300);
  },
  openExternal: async (target) => {
    if (/^https?:/i.test(target)) window.open(target, "_blank", "noopener,noreferrer");
    else console.info("[mock] open", target);
  },
};
