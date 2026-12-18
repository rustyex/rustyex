# rustyex website

A static Astro site for rustyex. It has no UI framework and no tracking. The Geist font is self-hosted.

## Run

1. Run `pnpm install`.
2. Run `pnpm dev --port 4321 --host 127.0.0.1`.
3. Open http://127.0.0.1:4321.

## Build

Run `pnpm build`. The static site lands in `dist/`. Run `pnpm preview` to serve it.

## Coming soon layer

A production build covers the page with a "Coming soon" card and adds a noindex tag. The dev server shows the page without it. Set `PUBLIC_COMING_SOON=true` or `false` to force the choice. `PUBLIC_LAUNCHED=true` also turns the layer off.

## Files

- `src/pages/index.astro` holds the page, its copy and the small script for the scroll reveal, the tour tabs and the light and dark switch.
- `src/styles/global.css` holds the styles for light and dark.
- `public/shots` holds WebP copies of `docs/screenshots`. Run `node scripts/screenshots.mjs` in the repository to make new ones, then copy the WebP files.
- `public/brand` and `public/fonts` hold the logo and the fonts.
