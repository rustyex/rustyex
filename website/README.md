# rustyex website

A static Astro site for rustyex. It has no UI framework and no tracking. The Geist font is self-hosted.

## Run

1. Run `pnpm install`.
2. Run `pnpm dev --port 4190 --host 127.0.0.1`.
3. Open http://127.0.0.1:4190.

## Build

Run `pnpm build`. The static site lands in `dist/`. Run `pnpm preview` to serve it.

## Files

- `src/pages/index.astro` holds the page and its copy.
- `src/styles/global.css` holds the styles.
- `public/brand`, `public/shots` and `public/fonts` hold copies of `docs/brand` and `docs/screenshots`.
