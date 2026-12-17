import { describe, expect, it } from "vitest";
// The project has no Node type package. Vitest runs in Node, so the import works at run time.
// @ts-ignore
import { readFileSync } from "node:fs";

// Glass surfaces let the page show through. This test mixes each surface over the backdrops that
// can sit behind it and checks the text contrast of every color theme on both sides.
// Body text needs 4.5:1 over every backdrop, also pure white and pure black.
// Muted text needs 4.5:1 over the page colors and a mid gray photo, and 3:1 over pure white and pure black.
// More than that would need near opaque surfaces. Reduce transparency gives solid surfaces for such cases.

const css: string = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

type Rgb = [number, number, number];
type Tokens = Record<string, [string, string]>;

function block(selector: string): string {
  const start = css.indexOf(selector + " {");
  if (start < 0) throw new Error("No block for " + selector);
  return css.slice(start, css.indexOf("\n}", start));
}

function tokensOf(body: string): Tokens {
  const out: Tokens = {};
  for (const m of body.matchAll(/--([\w-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\s*\)/g)) out[m[1]] = [m[2], m[3]];
  return out;
}

function percentsOf(body: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of body.matchAll(/--(glass-a(?:-bar)?):\s*(\d+)%/g)) out[m[1]] = Number(m[2]) / 100;
  return out;
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mix = (top: Rgb, bottom: Rgb, a: number): Rgb => top.map((c, i) => c * a + bottom[i] * (1 - a)) as Rgb;

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const base = tokensOf(block(":root"));
const palettes = ["copper", ...[...css.matchAll(/:root\[data-palette="(\w+)"\] \{/g)].map((m) => m[1])].filter((v, i, all) => all.indexOf(v) === i);
const extremes: Rgb[] = [[255, 255, 255], [0, 0, 0]];
const photo: Rgb = [128, 128, 128];
const pageTokens = ["bg", "bg-side", "bg-rail", "bg-sunken", "code-bg"];
// The room header and the top bar use the page tone. The rail and the room list share one surface of the side tone.
const surfaces: [string, string, string][] = [
  ["strong", "bg-elev", "glass-a"],
  ["bar", "bg-elev", "glass-a-bar"],
  ["header", "bg", "glass-a-bar"],
  ["chrome", "bg-side", "glass-a-bar"],
];

describe("glass contrast", () => {
  it("finds the eight color themes", () => {
    expect(palettes).toEqual(["copper", "soft", "midnight", "catppuccin", "neon", "aurora", "sunset", "graphite"]);
  });

  for (const palette of palettes) {
    const body = palette === "copper" ? "" : block(':root[data-palette="' + palette + '"]');
    const tokens: Tokens = { ...base, ...tokensOf(body) };
    const alphas = { ...percentsOf(block(":root")), ...percentsOf(body) };
    for (const [side, idx] of [["light", 0], ["dark", 1]] as const) {
      for (const [name, bgToken, alphaToken] of surfaces) {
        const alpha = alphas[alphaToken];
        const bg = rgb(tokens[bgToken][idx]);
        for (const textToken of ["fg", "fg-muted", "accent"] as const) {
          // Accent text is a link or an icon on these surfaces. It needs 3:1.
          if (textToken === "accent" && name !== "strong") continue;
          it(`${palette} ${side} ${name}: ${textToken} stays readable`, () => {
            const text = rgb(tokens[textToken][idx]);
            // The shared surface of rail and room list has only the page behind it. Content never scrolls under it.
            const page = (name === "chrome" ? ["bg", "bg-rail", "bg-side"] : pageTokens).map((t) => rgb(tokens[t][idx]));
            const strictMin = textToken === "accent" ? 3 : 4.5;
            const extremeMin = textToken === "fg" ? 4.5 : 3;
            for (const back of name === "chrome" ? page : [...page, photo]) expect(contrast(text, mix(bg, back, alpha))).toBeGreaterThanOrEqual(strictMin);
            if (name !== "chrome") for (const back of extremes) expect(contrast(text, mix(bg, back, alpha))).toBeGreaterThanOrEqual(extremeMin);
          });
        }
      }
    }
  }
});
