# Brand assets

The mark is a leaning copper r. A darker copper leg on the left turns it into an x. The mark sits on a near-black graphite tile. The wordmark is "rustyex" in lowercase, set in Geist Medium and converted to paths.

## Files

| File | Use |
|---|---|
| `app-icon.png` | 1024 px app icon on the macOS icon grid. It is the input for `pnpm tauri icon`. |
| `rustyex_icon.svg` | Flat color icon. |
| `rustyex_mono.svg` | One-color glyph. It uses `currentColor`. |
| `rustyex_favicon.svg` | Icon for 64 px and below. The leg is brighter and the gap is wider. |
| `rustyex_favicon_*.png` | Favicon exports at 16, 32, 64 and 256 px. |
| `rustyex_lockup.svg` | Icon and wordmark for light backgrounds. |
| `rustyex_lockup_dark.svg` | Icon and wordmark for dark backgrounds. |
| `src-tauri/icons/tray-template.png` | macOS menu bar icon. Render it from `rustyex_mono.svg` in black with `rsvg-convert -w 36 -h 36`. macOS tints it as a template image. |
| `source/mark.html` | three.js scene that renders the app icon. Its header comment holds the render command. |
| `source/concepts.js` | Polygon geometry for the mark. The scene and the SVGs share it. |
| `Geist_OFL.txt` | License of the Geist font, the SIL Open Font License 1.1. |

## Regenerate the app icons

1. Render `app-icon.png` from `source/mark.html` with headless Chrome.
2. Run `pnpm tauri icon docs/brand/app-icon.png`.
3. Copy `rustyex_favicon_32.png` to `src-tauri/icons/32x32.png` and `rustyex_favicon_64.png` to `src-tauri/icons/64x64.png`.
4. Rebuild `icon.icns` with `iconutil`. Use the favicon PNGs for the 16 and 32 px slots.
5. Rebuild `icon.ico` with ImageMagick. Use the favicon PNGs for 16, 32 and 64 px.

## Usage

Do not use Webex or Cisco names, logos or colors next to the mark. Add a note that the project is not affiliated with Cisco wherever the mark appears with the word Webex.
