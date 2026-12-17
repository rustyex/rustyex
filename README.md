# rustex

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rustyex_lockup_dark.svg">
    <img src="docs/brand/rustyex_lockup.svg" alt="rustyex logo" width="420">
  </picture>
</p>

rustex is an open source desktop client for Webex messaging. It is written in Rust with Tauri 2 and Svelte 5.

## Run it

1. Install Rust, Node and pnpm.
2. Run `pnpm install`.
3. Run `pnpm tauri dev`.
4. Copy a personal access token from https://developer.webex.com/docs/getting-started and paste it into the login screen. The token lasts 12 hours.

You can also set the token in the `RUSTEX_TOKEN` environment variable. Release builds store a pasted token in the macOS Keychain. Debug builds store it in `~/Library/Application Support/rustex-dev/token`, readable only by your user, because every debug build has a new ad hoc signature and the Keychain would ask again after each build.

To work on the UI in a normal browser with fake data, run `pnpm dev` and open http://localhost:1420/?demo.

## Features

- Spaces, direct messages, threads, mentions and saved messages with a local cache and full text search.
- Reactions, drafts, scheduled sending, forwarding, adaptive cards and a Files tab.
- Notification levels per space, a dock badge and Do not disturb that silences notifications.
- After a notification, focusing the window within 10 seconds opens the space and the message. macOS gives no click callback to the app.
- Meetings with a week calendar, scheduling, editing, cancelling and recordings.
- A reminder one minute before a meeting. Focus the window within 10 seconds to join in rustex.
- Video and audio calls in rustex with lobby admit. A gallery layout exists but is off by default.
- A Calling view with a dial pad and call history. It runs only on mock data for now, because the Webex Calling SDK is not added yet.
- Presence of your contacts and your own availability with a duration.

## Demo flags

Open http://localhost:1420/?demo in a browser to use fake data. Add flags to the address.

- `calling` shows the Calling view with a mock backend. `calling=off` shows the app without a license.
- `view=meetings`, `view=threads`, `view=saved` and `view=calling` open a view.
- `week` opens the week calendar. `recordings` opens the recordings. `meetingForm` opens the schedule form.
- `call=video` shows the call UI with fake streams. `meetingToast` shows a meeting reminder.
- `select=r-2` opens a space. `open=thread` opens a thread. `tab=people` opens the People tab.
- `openMessage=r-1:m-3` scrolls to a message as a notification click does.
- `colors=soft`, `colors=midnight` and `colors=catppuccin` pick a color theme.
- `search`, `palette`, `profile`, `details`, `personal=1`, `menu`, `conn=offline` and `replies=1` open other states.

## Layout

- `crates/webex-api` has the REST client and the Mercury websocket for live events.
- `crates/rustex-core` has the SQLite cache, full text search, sync and settings.
- `src-tauri` has the Tauri commands.
- `src` has the Svelte UI.

## Checks

Run `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `pnpm check`, `pnpm test` and `pnpm build`.

## License

MIT OR Apache-2.0.
