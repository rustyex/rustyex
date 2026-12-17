// Picks how the file viewer shows a file. Pure, so unit tests run without a DOM.

export type PreviewKind = "pdf" | "image" | "video" | "audio" | "text" | "other";

/** Largest text file that the viewer shows. */
export const TEXT_MAX = 2 * 1024 * 1024;

const BY_EXT: Record<string, PreviewKind> = {
  pdf: "pdf",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", bmp: "image", svg: "image", avif: "image", heic: "image", heif: "image", tif: "image", tiff: "image", ico: "image",
  mp4: "video", m4v: "video", mov: "video", webm: "video",
  mp3: "audio", m4a: "audio", aac: "audio", wav: "audio", flac: "audio", ogg: "audio", oga: "audio", opus: "audio",
  txt: "text", log: "text", md: "text", markdown: "text", json: "text", csv: "text", tsv: "text", xml: "text", yaml: "text", yml: "text", toml: "text", ini: "text", conf: "text",
  js: "text", mjs: "text", ts: "text", tsx: "text", jsx: "text", svelte: "text", vue: "text", html: "text", css: "text", scss: "text",
  rs: "text", py: "text", go: "text", java: "text", kt: "text", swift: "text", c: "text", h: "text", cpp: "text", hpp: "text", cs: "text", rb: "text", php: "text",
  sh: "text", zsh: "text", bash: "text", sql: "text", lua: "text", r: "text", dart: "text", gradle: "text", dockerfile: "text",
};

const IMAGE_MIME = /^image\/(png|jpe?g|gif|webp|bmp|svg\+xml|avif|hei[cf]|tiff|x-icon|vnd\.microsoft\.icon)$/;
const VIDEO_MIME = /^video\/(mp4|quicktime|webm|x-m4v)$/;
const AUDIO_MIME = /^audio\/(mpeg|mp3|mp4|x-m4a|aac|wav|x-wav|wave|flac|x-flac|ogg|opus|webm)$/;
const TEXT_MIME = /^(text\/(?!rtf)|application\/(json|.*\+json|xml|.*\+xml|javascript|x-javascript|typescript|x-yaml|yaml|toml|x-sh|sql|x-sql))/;
/** Types that say nothing about the content. The extension decides then. */
const GENERIC_MIME = /^(application\/(octet-stream|binary|x-binary|unknown|download|force-download)|binary\/octet-stream)$/;

/** Lower case extension of a file name without the dot. A name without one returns "". */
export function extOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  if (base.toLowerCase() === "dockerfile") return "dockerfile";
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

export function previewKind(name: string, mime: string | null | undefined): PreviewKind {
  const m = (mime ?? "").split(";")[0].trim().toLowerCase();
  if (m && !GENERIC_MIME.test(m)) {
    if (m === "application/pdf") return "pdf";
    if (IMAGE_MIME.test(m)) return "image";
    if (VIDEO_MIME.test(m)) return "video";
    if (AUDIO_MIME.test(m)) return "audio";
    if (TEXT_MIME.test(m)) return "text";
    // A specific type that the viewer cannot show. Code files often come as these.
    if (!/^(text\/x-|application\/x-)/.test(m)) return BY_EXT[extOf(name)] === "text" && m.startsWith("text/") ? "text" : "other";
  }
  return BY_EXT[extOf(name)] ?? "other";
}

/** Text for the viewer. JSON gets indented. Other text stays as it is. */
export function prettyText(text: string, name: string): string {
  if (extOf(name) === "json") {
    try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
  }
  return text;
}

/** MIME type for a blob URL. WebKit needs it for video and audio. */
export function blobType(name: string, mime: string | null | undefined): string {
  if (mime && !GENERIC_MIME.test(mime)) return mime;
  const e = extOf(name);
  const known: Record<string, string> = {
    pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", heic: "image/heic",
    mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", flac: "audio/flac",
  };
  return known[e] ?? "application/octet-stream";
}

/** Index after a step of `delta`, wrapped around the list. */
export function stepIndex(index: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((index + delta) % length) + length) % length;
}
