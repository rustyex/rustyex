# Development notes

## Run from source

1. Install Rust, Node and pnpm.
2. Run `pnpm install`.
3. Run `pnpm tauri dev`.

You can set a personal access token in the `RUSTYEX_TOKEN` environment variable. Get one at https://developer.webex.com/docs/getting-started. It lasts 12 hours. Release builds store a pasted token in the macOS Keychain. Debug builds store it in `~/Library/Application Support/rustyex-dev/token`, readable only by your user. Every debug build has a new ad hoc signature, so the Keychain would ask again after each build.

## Webex SDK in development

The default build has no Webex SDK. Calls open in the Webex app. To run in-app calls in development, set `RUSTYEX_SDK=bundled`.

- `RUSTYEX_SDK=bundled pnpm tauri dev` runs the app with in-app calls.
- `RUSTYEX_SDK=bundled pnpm build` builds the frontend with the SDK. This is the only way to get the SDK code into `dist`.
- `pnpm tauri build` for a release uses the default and leaves the SDK out, unless the variable is set.
- A script of `pnpm build` without the variable must leave "@webex" and "plugin-meetings" out of `dist/assets`. Check with `grep -rlE "@webex|plugin-meetings" dist`.

In the code, `virtual:rustyex-sdk` is the import for the SDK adapter. Vite maps it to `src/lib/calls/sdk.ts` with the variable and to `src/lib/calls/sdkRuntime.ts` without it. The second entry loads the file that the user installed. Use `sdkAvailable()` from `src/lib/calls/availability.ts` to test in the UI whether the SDK is there. See [SDK.md](SDK.md).

Without the SDK, these features stay off because they need the SDK instance. Read markers synced with Webex, reactions, flags, notification levels pushed to Webex and live presence. Local read markers and the REST features keep working.

## Demo mode

Run `pnpm dev` and open http://localhost:1420/?demo in a browser to use fake data. Add flags to the address.

- `calling` shows the Calling view with a mock backend. `calling=off` shows the app without a license.
- `view=meetings`, `view=threads`, `view=saved` and `view=calling` open a view.
- `week` opens the week calendar. `recordings` opens the recordings. `meetingForm` opens the schedule form.
- `call=video` shows the call UI with fake streams. `call=transcribe` adds the transcript panel. `call=captions` shows the live captions. `notes=noscope` and `notes=empty` change the Webex transcript lists of the Recordings tab. `meetingToast` shows a meeting reminder.
- `select=r-2` opens a space. `open=thread` opens a thread. `tab=people` opens the People tab.
- `openMessage=r-1:m-3` scrolls to a message as a notification click does.
- `colors=soft`, `colors=midnight` and `colors=catppuccin` pick a color theme.
- `search`, `palette`, `profile`, `details`, `personal=1`, `menu`, `conn=offline` and `replies=1` open other states.
- `large=1` adds 300 people, 2000 spaces and the space Large history with 50000 messages. docs/PERFORMANCE.md uses it.

## Link scheme

rustyex registers the `rustyex://` scheme with the Tauri deep link plugin. The bundle declares it in `plugins.deep-link` of `src-tauri/tauri.conf.json`. A dev run on macOS does not register the scheme. Test links with a bundle or with the demo hook `?link=<url>`.

| Link | Effect |
|---|---|
| `rustyex://space/<space id>` | Opens a space. |
| `rustyex://person?email=<address>` | Opens the chat with a person. A person without a chat opens an empty draft chat. |
| `rustyex://person?id=<person id>` | The same, by Webex person id. |
| `rustyex://compose?space=<space id>&text=<text>` | Opens a space and puts the text in its draft. |
| `rustyex://join?link=<https url>&title=<title>` | Starts the join flow for a meeting link. |
| `rustyex://search?q=<text>` | Opens the search panel with the text. |

Encode every value as a URL component. A link never sends a message. A compose link only fills the draft, and an existing draft keeps its text above the new text. A join link accepts https only. Text is cut at 4000 characters.

Rust only checks the scheme and the size and queues the link. The UI reads the queue with `take_deep_links` and parses it in `src/lib/deepLink.ts`. A link that arrives before login waits in the queue. The Raycast example is `docs/examples/raycast-rustyex-compose.sh`. In a shell, test with `open "rustyex://search?q=budget"`.

## Spotlight and accessibility checks

On macOS, `src-tauri/src/spotlight.rs` indexes spaces and people with Core Spotlight. The identifiers are `space:<id>` and `person:<id>` in the domain `dev.rustyex.app.spotlight`. A click on a result becomes a `rustyex://space/<id>` or `rustyex://person?id=<id>` link. Tao handles the continue activity call of the app delegate for web links only, so `install()` swaps that method and passes other activities on. Test it with a bundle in /Applications. Search for a space name in Spotlight and click the result. The demo mock keeps the index in memory.

For the accessibility check, run `pnpm dev` and load demo views in headless Chrome. Inject axe-core and call `axe.run`. The views to cover are the base view, select, people, search, palette, profile, details, menu, call and the Settings tabs, in light and dark and with `colors=` themes.

## Pop out windows and drag out

The space menu and the command palette have Open in new window. Rust opens a window with the label `space-<hash>` and the page `index.html?popout=<space id>`. The page mounts `src/PopoutApp.svelte`, which has the message list and the composer of one space. Rust sends each core event to all windows, so both stay in sync. Calls, rules, auto replies and reminders run in the main window only. The capability file lists `space-*` next to `main`.

Attachments in the message list drag out to Finder and other apps. The hover loads the file into the preview cache. The drag uses `tauri-plugin-drag` through `plugin:drag|start_drag`. Files over 200 MB do not prefetch. This needs a manual test on a Mac.

## Checks

Run `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `pnpm check`, `pnpm test` and `pnpm build`.

## Screenshots

The images in docs/screenshots come from demo mode at 1440 by 900 pixels with device scale 2. Run `node scripts/screenshots.mjs` to capture them again. The script starts its own vite server, takes each shot as PNG and WebP and builds the layered image themes.webp from five theme shots. Add `--only=inbox,themes` to capture some shots only, or `--base=<url>` to use a running server. Install the browser once with `pnpm exec playwright install chromium`.

- messaging-dark and messaging-light use `?demo&select=r-1` with a dark or light system theme.
- theme-neon, theme-aurora, theme-sunset, theme-catppuccin and theme-midnight add `colors=`.
- call-transcript uses `?demo&call=transcribe`.
- meetings-week uses `?demo&view=meetings&week`.
- inbox, settings and palette click the rail or press Cmd+K.
- search uses `?demo&search=release`, and welcome uses `?demo&welcome=1`.
- reactions clicks the first reaction pill of the newest message.
- file-viewer and emoji-picker are older manual shots.

The website uses copies of the WebP files in website/public/shots.

## Release

1. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and the workspace `Cargo.toml`. Add an entry to `CHANGELOG.md`.
2. Run `pnpm tauri build --bundles app,dmg` without `RUSTYEX_SDK`. The release build must not contain the Webex SDK.
3. Check the bundle with `rg -l -uu plugin-meetings target/release/bundle/macos/rustyex.app`. It must find nothing.
4. Tag the commit, for example `git tag -a v0.1.0 -m "rustyex 0.1.0"`, and push the tag.
5. Run `gh release create v0.1.0 target/release/bundle/dmg/rustyex_0.1.0_aarch64.dmg --prerelease` with release notes.

## Website

The site in `website/` is a static Astro site on Cloudflare Workers at https://rustyex.com.

1. Run `pnpm install` and `pnpm dev` in `website/` to work on it.
2. Run `pnpm build` and `wrangler deploy` in `website/` to publish it.
3. A production build shows a blurred "Coming soon" layer and a noindex tag. `pnpm dev` shows the page without them. Set `PUBLIC_COMING_SOON=false` or `PUBLIC_LAUNCHED=true` to build without the layer, or `PUBLIC_COMING_SOON=true` to see it in dev.
