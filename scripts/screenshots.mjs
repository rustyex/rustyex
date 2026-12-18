// Captures the screenshots in docs/screenshots from demo mode.
// Run it with "node scripts/screenshots.mjs" from the repo root.
// It starts its own vite server on a free port. Pass --base=<url> to use a running server instead.
// Pass --only=name1,name2 to capture some shots only.
// Every shot is 1440 by 900 at device scale 2 and is saved as PNG and WebP.
// themes.png and themes.webp stack several theme shots with offsets, like a pile of windows.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "docs", "screenshots");
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const only = args.only ? new Set(args.only.split(",")) : null;
const W = 1440;
const H = 900;

/** Finds a free TCP port on the loopback address. */
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

/** Starts vite beside any running dev server and waits until it answers. */
async function startVite() {
  const port = await freePort();
  const proc = spawn("pnpm", ["exec", "vite", "--port", String(port), "--strictPort", "--host", "127.0.0.1", "--bypass-lock"], { cwd: root, stdio: "ignore" });
  const base = "http://127.0.0.1:" + port;
  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch(base + "/");
      if (res.ok) return { base, stop: () => proc.kill() };
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill();
  throw new Error("vite did not start");
}

// Hides the text caret and anything that only exists in demo mode.
const HIDE = `
  * { caret-color: transparent !important; }
  [data-demo-only], .demo-only, .demo-badge { display: none !important; }
`;

const roomList = (page) => page.getByRole("navigation", { name: "Room list" });

/** Opens a rail item such as Inbox or Settings. */
async function rail(page, name) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name, exact: true }).click();
}

/** Presses the palette shortcut until the palette shows. */
async function palette(page) {
  const dlg = page.getByRole("dialog", { name: "Command palette" });
  for (let i = 0; i < 8 && !(await dlg.isVisible()); i++) {
    await page.keyboard.press("ControlOrMeta+k");
    await page.waitForTimeout(300);
  }
  await dlg.waitFor();
  await page.keyboard.type("go to", { delay: 40 });
}

/** Opens Settings on the Appearance tab. */
async function settings(page) {
  await rail(page, "Settings");
  const dlg = page.getByRole("dialog", { name: "Settings" });
  await dlg.waitFor();
  await dlg.getByRole("tab", { name: "Appearance" }).click();
}

/** Opens the reaction popover on the newest message with reactions. */
async function reactions(page) {
  const pill = page.getByRole("group", { name: "Reactions" }).last().getByRole("button").first();
  const pop = page.getByRole("dialog", { name: /^Reactions with / });
  for (let i = 0; i < 8 && !(await pop.isVisible()); i++) {
    await pill.click();
    await page.waitForTimeout(300);
  }
  await pop.waitFor();
}

// Each shot has a name, the demo query, the color scheme and an optional action.
const shots = [
  { name: "messaging-dark", query: "&select=r-1", scheme: "dark" },
  { name: "messaging-light", query: "&select=r-1", scheme: "light" },
  { name: "theme-neon", query: "&select=r-1&colors=neon", scheme: "dark" },
  { name: "theme-aurora", query: "&select=r-1&colors=aurora", scheme: "dark" },
  { name: "theme-sunset", query: "&select=r-1&colors=sunset", scheme: "light" },
  { name: "theme-catppuccin", query: "&select=r-1&colors=catppuccin", scheme: "dark" },
  { name: "theme-midnight", query: "&select=r-1&colors=midnight", scheme: "dark" },
  { name: "call-transcript", query: "&call=transcribe", scheme: "dark", wait: 9000 },
  { name: "meetings-week", query: "&view=meetings&week", scheme: "dark" },
  { name: "inbox", query: "", scheme: "dark", action: (p) => rail(p, "Inbox") },
  { name: "search", query: "&search=release", scheme: "dark" },
  { name: "reactions", query: "&select=r-1", scheme: "dark", action: reactions },
  { name: "palette", query: "", scheme: "dark", action: palette },
  { name: "settings", query: "", scheme: "dark", action: settings },
  { name: "welcome", query: "&welcome=1", scheme: "dark" },
];

// The layered image, from back to front.
const layers = ["messaging-light", "theme-aurora", "theme-catppuccin", "messaging-dark", "theme-neon"];

/** Encodes a PNG as WebP in the browser, so the script needs no image library. */
async function toWebp(page, png, quality = 0.86) {
  const b64 = await page.evaluate(async ({ data, quality }) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", quality).split(",")[1];
  }, { data: png.toString("base64"), quality });
  return Buffer.from(b64, "base64");
}

/** Builds themes.png and themes.webp from the theme shots. */
async function composeThemes(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const imgs = await Promise.all(layers.map(async (n) => "data:image/png;base64," + (await readFile(join(out, n + ".png"))).toString("base64")));
  // Each window sits a bit lower and to the right of the one behind it.
  const w = 1040;
  const h = Math.round((w * H) / W);
  const dx = 120;
  const dy = 64;
  const x0 = 40;
  const y0 = 30;
  const frames = imgs.map((src, i) => `<div class="win" style="left:${x0 + i * dx}px;top:${y0 + i * dy}px;z-index:${i}"><img src="${src}"></div>`).join("");
  const width = x0 * 2 + w + dx * (imgs.length - 1);
  const height = y0 * 2 + h + dy * (imgs.length - 1) + 40;
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>
    html,body{margin:0;background:transparent}
    .win{position:absolute;width:${w}px;height:${h}px;border-radius:14px;overflow:hidden;
      box-shadow:0 0 0 1px rgba(0,0,0,.18),0 2px 6px rgba(0,0,0,.18),0 24px 60px -12px rgba(0,0,0,.45)}
    .win img{width:100%;height:100%;display:block}
  </style>${frames}`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const png = await page.screenshot({ omitBackground: true });
  await writeFile(join(out, "themes.png"), png);
  await writeFile(join(out, "themes.webp"), await toWebp(page, png, 0.85));
  await ctx.close();
  console.log("themes", width + "x" + height);
}

async function main() {
  await mkdir(out, { recursive: true });
  const server = args.base ? { base: args.base, stop: () => {} } : await startVite();
  const browser = await chromium.launch();
  try {
    // The first load lets vite optimize its dependencies. Vite may reload the page once.
    const warm = await browser.newPage();
    await warm.goto(server.base + "/?demo");
    await roomList(warm).waitFor({ timeout: 120_000 });
    await warm.waitForTimeout(1500);
    await warm.close();
    const encoder = await browser.newPage();
    for (const s of shots) {
      if (only && !only.has(s.name)) continue;
      const ctx = await browser.newContext({
        viewport: { width: W, height: H },
        deviceScaleFactor: 2,
        colorScheme: s.scheme,
        reducedMotion: "reduce",
        locale: "en-US",
      });
      const page = await ctx.newPage();
      await page.goto(server.base + "/?demo" + s.query);
      await page.getByRole("navigation", { name: "Main" }).waitFor({ timeout: 30_000 });
      await page.addStyleTag({ content: HIDE });
      await page.waitForTimeout(s.wait ?? 900);
      if (s.action) await s.action(page);
      await page.waitForTimeout(700);
      await page.mouse.move(0, H - 1);
      const png = await page.screenshot();
      await writeFile(join(out, s.name + ".png"), png);
      await writeFile(join(out, s.name + ".webp"), await toWebp(encoder, png));
      await ctx.close();
      console.log("shot", s.name);
    }
    if (!only || only.has("themes")) await composeThemes(browser);
  } finally {
    await browser.close();
    server.stop();
  }
}

await main();
