// GIF search behind one interface. GIPHY is the first provider. Webex itself uses GIPHY.
// The mock provider works offline for demo mode and makes no network request.
import type { UploadFile } from "../types";
import { t } from "../i18n.svelte";

/** The size limit of a GIF that rustyex sends. */
export const MAX_GIF_BYTES = 8 * 1024 * 1024;
export const GIPHY_RATING = "g";
export const PAGE_SIZE = 24;

/** One file of a GIF at one quality. "bytes" is 0 when the service does not say. */
export interface GifRendition { url: string; width: number; height: number; bytes: number }

export interface GifItem {
  id: string;
  title: string;
  /** Small image for the grid. */
  preview: GifRendition;
  /** Files to send, from the best quality to the smallest. */
  renditions: GifRendition[];
}

export interface GifPage { items: GifItem[]; /** Offset of the next page. null at the end. */ next: number | null }

export interface GifRequest { offset?: number; limit?: number; signal?: AbortSignal }

export interface GifProvider {
  id: string;
  name: string;
  /** True when the provider reads from the network. */
  remote: boolean;
  search(query: string, req?: GifRequest): Promise<GifPage>;
  trending(req?: GifRequest): Promise<GifPage>;
}

// ---------- GIPHY ----------

interface GiphyImage { url?: string; width?: string; height?: string; size?: string }
interface GiphyGif { id: string; title?: string; images?: Record<string, GiphyImage | undefined> }
interface GiphyResponse { data?: GiphyGif[]; pagination?: { total_count?: number; count?: number; offset?: number } }

const GIPHY_SEND = ["original", "downsized_large", "downsized", "fixed_height", "fixed_width", "fixed_height_small", "fixed_width_small"];
const GIPHY_PREVIEW = ["fixed_width_small", "fixed_width", "fixed_height_small", "downsized"];

function rendition(img: GiphyImage | undefined): GifRendition | null {
  if (!img?.url || !/^https:\/\//.test(img.url)) return null;
  return { url: img.url, width: Number(img.width) || 0, height: Number(img.height) || 0, bytes: Number(img.size) || 0 };
}

/** Turns the answer of GIPHY into a page. Exported for tests. */
export function parseGiphy(body: GiphyResponse, offset: number): GifPage {
  const items: GifItem[] = [];
  for (const g of body.data ?? []) {
    const imgs = g.images ?? {};
    const sends = GIPHY_SEND.map((k) => rendition(imgs[k])).filter((r): r is GifRendition => r !== null);
    const preview = GIPHY_PREVIEW.map((k) => rendition(imgs[k])).find((r) => r !== null) ?? sends[sends.length - 1];
    if (!g.id || !preview || sends.length === 0) continue;
    items.push({ id: g.id, title: g.title ?? "", preview, renditions: sends });
  }
  const total = body.pagination?.total_count ?? 0;
  const next = offset + (body.data?.length ?? 0);
  return { items, next: (body.data?.length ?? 0) > 0 && next < total ? next : null };
}

export function giphyProvider(apiKey: string, fetcher: typeof fetch = (...a) => fetch(...a), rating = GIPHY_RATING): GifProvider {
  async function get(path: string, params: Record<string, string>, req: GifRequest): Promise<GifPage> {
    const offset = req.offset ?? 0;
    const q = new URLSearchParams({ api_key: apiKey, limit: String(req.limit ?? PAGE_SIZE), offset: String(offset), rating, ...params });
    const res = await fetcher("https://api.giphy.com/v1/gifs/" + path + "?" + q.toString(), { signal: req.signal });
    if (!res.ok) {
      // The status is enough. The URL holds the key and stays out of the message.
      throw new Error(res.status === 401 || res.status === 403 ? t("logic.gif.refused") : res.status === 429 ? t("logic.gif.rateLimit") : t("logic.gif.status", { status: res.status }));
    }
    return parseGiphy((await res.json()) as GiphyResponse, offset);
  }
  return {
    id: "giphy",
    name: "GIPHY",
    remote: true,
    search: (query, req = {}) => get("search", { q: query, lang: "en" }, req),
    trending: (req = {}) => get("trending", {}, req),
  };
}

// ---------- mock for demo mode ----------

const MOCK_COLORS: [string, string, string][] = [
  ["Thumbs up", "#e8793a", "#f3b27a"],
  ["Celebrate", "#7a5ae0", "#b9a4f5"],
  ["Facepalm", "#2f9e8f", "#8ad6cb"],
  ["Mind blown", "#d6457a", "#f0a0bf"],
  ["Coffee time", "#8a6a4a", "#d4b898"],
  ["On it", "#3a7bd5", "#9cc1f0"],
];

function placeholder(label: string, a: string, b: string, w: number, h: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    `<rect width="100%" height="100%" fill="url(#g)"/>` +
    `<text x="50%" y="50%" fill="#fff" font-family="sans-serif" font-size="${Math.round(h / 8)}" font-weight="700" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

const MOCK_ITEMS: GifItem[] = MOCK_COLORS.map(([title, a, b], i) => {
  const mk = (w: number, h: number): GifRendition => ({ url: placeholder(title, a, b, w, h), width: w, height: h, bytes: 2000 });
  return { id: "mock-" + i, title, preview: mk(160, 100 + (i % 3) * 30), renditions: [mk(320, 200)] };
});

export function mockGifProvider(): GifProvider {
  const page = (items: GifItem[]): Promise<GifPage> => Promise.resolve({ items, next: null });
  return {
    id: "mock",
    name: "Demo GIFs",
    remote: false,
    search: (q) => page(MOCK_ITEMS.filter((g) => g.title.toLowerCase().includes(q.trim().toLowerCase()))),
    trending: () => page(MOCK_ITEMS),
  };
}

// ---------- sending ----------

/** The renditions that may fit, from the best quality down. A file of unknown size stays in. */
export function candidates(item: GifItem, max = MAX_GIF_BYTES): GifRendition[] {
  return item.renditions.filter((r) => r.bytes === 0 || r.bytes <= max);
}

function extOf(mime: string): string {
  if (mime === "image/gif") return "gif";
  if (mime === "image/webp") return "webp";
  if (mime === "image/svg+xml") return "svg";
  return "gif";
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Safe file name from a title. */
export function gifFileName(title: string, id: string, mime: string): string {
  const base = title.replace(/\s+GIF\b.*$/i, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return (base || "gif") + "-" + id.slice(0, 8) + "." + extOf(mime);
}

/**
 * Downloads a GIF and returns it as an upload. It tries the best rendition that fits first.
 * A rendition that turns out larger than the limit after download is skipped.
 */
export async function downloadGif(item: GifItem, fetcher: typeof fetch = (...a) => fetch(...a), max = MAX_GIF_BYTES): Promise<UploadFile> {
  let lastErr: unknown = null;
  for (const r of candidates(item, max)) {
    try {
      const res = await fetcher(r.url);
      if (!res.ok) throw new Error(t("logic.gif.downloadFailed", { status: res.status }));
      const blob = await res.blob();
      if (blob.size > max) continue;
      const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/gif";
      return { fileName: gifFileName(item.title, item.id, mime), mimeType: mime, dataBase64: await toBase64(blob) };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(t("logic.gif.tooBig", { mb: MAX_GIF_BYTES / (1024 * 1024) }));
}
