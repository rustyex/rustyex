// Cached file lookups. Each url is fetched once per session.
import { api } from "./api";
import type { FileInfo } from "./types";
import { fileLabel } from "./util";

const infos = new Map<string, Promise<FileInfo>>();
const previews = new Map<string, Promise<string>>();

export function getFileInfo(url: string): Promise<FileInfo> {
  let p = infos.get(url);
  if (!p) {
    p = api.fileInfo(url).catch(() => ({ url, name: fileLabel(url, 0), size: null, mimeType: null }));
    infos.set(url, p);
  }
  return p;
}

/** Rejects when the preview is not available, for example for files over 8 MB. */
export function getPreview(url: string): Promise<string> {
  let p = previews.get(url);
  if (!p) {
    p = api.filePreview(url);
    // A failed lookup is not cached. A file that Webex still scans works on a later try.
    p.catch(() => { if (previews.get(url) === p) previews.delete(url); });
    previews.set(url, p);
  }
  return p;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

export function isImageInfo(info: FileInfo): boolean {
  if (info.mimeType) return info.mimeType.startsWith("image/");
  return IMAGE_EXT.test(info.name);
}
