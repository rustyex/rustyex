import { describe, expect, it } from "vitest";
import { coverRect, formatBackground, parseBackground, resolveLook } from "./choice";

describe("background choice", () => {
  it("parses and formats the setting", () => {
    expect(parseBackground(undefined)).toEqual({ kind: "none" });
    expect(parseBackground("blur")).toEqual({ kind: "blur" });
    expect(parseBackground("image:dusk")).toEqual({ kind: "image", id: "dusk" });
    expect(parseBackground("custom")).toEqual({ kind: "custom" });
    expect(parseBackground("image:")).toEqual({ kind: "none" });
    expect(parseBackground("odd")).toEqual({ kind: "none" });
    for (const v of ["none", "blur", "image:sage", "custom"]) expect(formatBackground(parseBackground(v))).toBe(v);
  });

  it("falls back to blur when an image is missing", () => {
    const images = { dusk: "/dusk.jpg" };
    expect(resolveLook({ kind: "none" }, images, null)).toBeNull();
    expect(resolveLook({ kind: "image", id: "dusk" }, images, null)).toEqual({ kind: "image", url: "/dusk.jpg" });
    expect(resolveLook({ kind: "image", id: "gone" }, images, null)).toEqual({ kind: "blur" });
    expect(resolveLook({ kind: "custom" }, images, null)).toEqual({ kind: "blur" });
    expect(resolveLook({ kind: "custom" }, images, "data:x")).toEqual({ kind: "image", url: "data:x" });
  });

  it("covers the box and keeps the aspect", () => {
    const r = coverRect(960, 540, 640, 480);
    expect(r.h).toBe(480);
    expect(r.y).toBe(0);
    expect(r.w).toBeCloseTo(853.333, 2);
    expect(r.x).toBeCloseTo(-106.667, 2);
    expect(coverRect(0, 0, 640, 480)).toEqual({ x: 0, y: 0, w: 640, h: 480 });
  });
});
