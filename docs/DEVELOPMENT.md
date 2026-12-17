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

## Checks

Run `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `pnpm check`, `pnpm test` and `pnpm build`.

## Screenshots

The images in docs/screenshots come from demo mode at 1440 by 900 pixels. Dark shots use a dark system theme. Light shots use a light system theme.

- messaging-light and messaging-dark use `?demo&select=r-1`.
- call-transcript uses `?demo&call=transcribe`.
- file-viewer opens q3-report.pdf from the Platform team space.
- emoji-picker opens the emoji button of the composer.
- meetings-week uses `?demo&view=meetings&week`.
- settings opens Settings and the Appearance tab.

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
3. The page shows a blurred "Coming soon" layer and a noindex tag. Build with `PUBLIC_LAUNCHED=true` to remove both at launch.
