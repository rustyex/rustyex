// The video background setting. Pure helpers without DOM access, so unit tests can run them.

/** What the user picked. "image" names a built-in image. "custom" is the image the user uploaded. */
export type BackgroundChoice =
  | { kind: "none" }
  | { kind: "blur" }
  | { kind: "image"; id: string }
  | { kind: "custom" };

/** What the pipeline draws behind the person. */
export type BackgroundLook = { kind: "blur" } | { kind: "image"; url: string };

/** Reads the setting value. Unknown values mean no effect. */
export function parseBackground(value: string | null | undefined): BackgroundChoice {
  const v = (value ?? "").trim();
  if (v === "blur") return { kind: "blur" };
  if (v === "custom") return { kind: "custom" };
  if (v.startsWith("image:") && v.length > 6) return { kind: "image", id: v.slice(6) };
  return { kind: "none" };
}

/** Writes the setting value. */
export function formatBackground(c: BackgroundChoice): string {
  if (c.kind === "image") return "image:" + c.id;
  return c.kind;
}

/**
 * Turns a choice into what the pipeline draws. Returns null for no effect.
 * A built-in id that does not exist or a missing custom image falls back to blur.
 * Blur keeps the room private, so it is the safe fallback.
 */
export function resolveLook(c: BackgroundChoice, images: Record<string, string>, custom: string | null): BackgroundLook | null {
  if (c.kind === "none") return null;
  if (c.kind === "blur") return { kind: "blur" };
  const url = c.kind === "custom" ? custom : images[c.id];
  return url ? { kind: "image", url } : { kind: "blur" };
}

/** Size that covers a box with the same aspect as the source. Used to draw images and frames. */
export function coverRect(sw: number, sh: number, dw: number, dh: number): { x: number; y: number; w: number; h: number } {
  if (sw <= 0 || sh <= 0) return { x: 0, y: 0, w: dw, h: dh };
  const scale = Math.max(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  return { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}
