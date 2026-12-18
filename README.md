<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rustyex_lockup_dark.svg">
    <img src="docs/brand/rustyex_lockup.svg" alt="rustyex logo" width="420">
  </picture>
</p>

<h3 align="center">A fast, native desktop client for Webex.</h3>

<p align="center">Messaging, meetings and calls in one window. A local cache, local search and local AI. Written in Rust.</p>

<p align="center">
  <a href="https://github.com/rustyex/rustyex/releases/latest"><img alt="Release 0.2.0 preview" src="https://img.shields.io/badge/release-0.2.0%20preview-1f1f23"></a>
  <img alt="Platform macOS" src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-1f1f23">
  <img alt="Built with Rust and Tauri" src="https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri%202-c8693a?logo=rust&logoColor=white">
  <img alt="Svelte 5" src="https://img.shields.io/badge/UI-Svelte%205-1f1f23?logo=svelte&logoColor=ff3e00">
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-c8693a"></a>
  <img alt="Status early development" src="https://img.shields.io/badge/status-early%20development-1f1f23">
</p>

<p align="center">
  <a href="https://rustyex.com">Website</a> ·
  <a href="https://github.com/rustyex/rustyex/releases/latest">Download</a> ·
  <a href="docs/FEATURES.md">All features</a> ·
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

<p align="center">
  <a href="docs/screenshots/themes.png"><img src="docs/screenshots/themes.webp" alt="Five rustyex windows in the color themes Copper light, Aurora, Catppuccin, Copper dark and Neon, stacked with offsets" width="900"></a>
</p>

> **Unofficial.** rustyex is an independent project. It is not affiliated with, endorsed by or sponsored by Cisco. Webex is a trademark of Cisco.

rustyex is an open source desktop client for Webex messaging, meetings and calls. It is written in Rust with Tauri 2 and Svelte 5. It keeps a local cache of your messages, so spaces open fast and search works across your whole history. All screenshots show demo mode with fake data.

## Contents

- [Messaging](#messaging)
- [Search and Ask](#search-and-ask)
- [Inbox](#inbox)
- [Meetings and calls](#meetings-and-calls)
- [Themes and look](#themes-and-look)
- [And more](#and-more)
- [Keyboard first](#keyboard-first)
- [Privacy and local data](#privacy-and-local-data)
- [Install](#install)
- [First login](#first-login)
- [The Webex SDK file](#the-webex-sdk-file)
- [MCP server](#mcp-server)
- [Demo mode and development](#demo-mode-and-development)
- [License](#license)

## Messaging

Spaces, direct messages, threads, mentions, reactions and drafts. Scheduled sending and undo send. A split view shows two spaces side by side, and any space can pop out into its own window. A click on a reaction lists the people who reacted and when. Folders, saved filters, pins, snippets, local rules, archive and low priority, and bookmarks keep a busy account in order.

<p align="center">
  <a href="docs/screenshots/reactions.png"><img src="docs/screenshots/reactions.webp" alt="A space with messages and the reaction popover with the people who reacted and the time" width="880"></a>
</p>

## Search and Ask

The local cache has full text search across your whole history and your saved transcripts. With the Webex SDK, search can also ask Webex for messages that the cache lacks. The Ask tab answers a question from your cached messages with a local model. Each claim carries a number that jumps to the message.

<p align="center">
  <a href="docs/screenshots/search.png"><img src="docs/screenshots/search.webp" alt="The search panel with results from several spaces" width="880"></a>
</p>

## Inbox

The inbox lists the unread messages of all spaces, newest first. J and K move, E marks a space as done, H opens Remind me, R opens a quick reply and Enter opens the space. The Unanswered tab lists your questions that got no reply. Notifications have levels and sounds per space, quiet hours, VIP people, focus mode, reminders and inline reply.

<p align="center">
  <a href="docs/screenshots/inbox.png"><img src="docs/screenshots/inbox.webp" alt="The inbox with unread messages and the key hints at the bottom" width="880"></a>
</p>

## Meetings and calls

A week calendar lets you schedule, edit and cancel meetings and open recordings, Webex transcripts and summaries. Meetings from your Mac calendar with a Webex, Zoom, Teams or Google Meet link get a Join button. Calls open in the Webex app by default. With the Webex SDK file they run inside rustyex, with lobby admit, live captions and a live transcript that a Parakeet model writes on your computer.

<p align="center">
  <a href="docs/screenshots/call-transcript.png"><img src="docs/screenshots/call-transcript.webp" alt="A video call with the lobby banner and a live transcript" width="880"></a>
</p>

<p align="center">
  <a href="docs/screenshots/meetings-week.png"><img src="docs/screenshots/meetings-week.webp" alt="The week calendar of the Meetings view" width="880"></a>
</p>

## Themes and look

Light and dark follow the system. Eight color themes are Copper, Soft, Midnight, Catppuccin, Neon, Aurora, Sunset and Graphite. Neon stays dark. A liquid glass look covers the bars, menus and dialogs, and Reduce transparency makes every surface solid. Density, text size and an optional translucent window are in Settings, Appearance.

<p align="center">
  <a href="docs/screenshots/settings.png"><img src="docs/screenshots/settings.webp" alt="The Appearance tab of the settings with the eight color themes" width="880"></a>
</p>

<table>
  <tr>
    <td width="33%"><a href="docs/screenshots/theme-neon.png"><img src="docs/screenshots/theme-neon.webp" alt="The Neon theme"></a><br><sub>Neon</sub></td>
    <td width="33%"><a href="docs/screenshots/theme-aurora.png"><img src="docs/screenshots/theme-aurora.webp" alt="The Aurora theme"></a><br><sub>Aurora</sub></td>
    <td width="33%"><a href="docs/screenshots/theme-sunset.png"><img src="docs/screenshots/theme-sunset.webp" alt="The Sunset theme in light mode"></a><br><sub>Sunset, light</sub></td>
  </tr>
</table>

## And more

| Feature | What it does |
|---|---|
| Files | A Files tab for each space, a viewer for PDFs, images and text, and drag out into Finder. |
| Local AI | Transcription with Parakeet. Summaries, rewrite, translation and Ask with Qwen3 4B. Everything runs on your computer. |
| Voice clips | Record a clip with a live waveform. Audio attachments play inline. |
| Link previews | Off by default. A small card under a message with a link. |
| First start | A login screen with the integration steps, a welcome sheet after the first login and an SDK install helper. |
| Desktop | A menu bar item, a global shortcut, Spotlight search, a link scheme for launchers and launch at login. |
| Languages | English and German. The app follows the system language, and Settings, General can pick one. Dates, times and numbers follow it too. |
| MCP server | AI agents can read and search your spaces. Write tools ask you first. Off by default. |
| Large accounts | The room list renders only the rows near the visible part. With 2000 spaces the longest frame at start is about 89 ms. [docs/PERFORMANCE.md](docs/PERFORMANCE.md) has the measurements. |
| Accessibility | Keyboard menus and dialogs, screen reader announcements, and support for reduced motion, reduced transparency and more contrast. |

[docs/FEATURES.md](docs/FEATURES.md) describes every feature. [docs/PLATFORMS.md](docs/PLATFORMS.md) lists what works on Linux and Windows.

## Keyboard first

<p align="center">
  <a href="docs/screenshots/palette.png"><img src="docs/screenshots/palette.webp" alt="The command palette with actions" width="700"></a>
</p>

Shortcuts use Cmd on macOS and Ctrl on Linux and Windows. Cmd+/ opens the full list in the app.

| Keys | Action |
|---|---|
| Cmd+K | Command palette |
| Cmd+Shift+F | Search messages |
| Cmd+/ | Keyboard shortcuts |
| Cmd+1 to Cmd+4 | Messaging, Threads, Meetings, Mentions |
| Cmd+N | Create a space |
| Cmd+Shift+N | Message a person |
| Alt+Up and Alt+Down | Previous and next space |
| Cmd+Shift+A | Next unread space |
| J and K | Focus the next or previous message |
| E, R and Q | Edit, reply in thread and quote the focused message |
| Up in an empty composer | Edit my last message |
| Cmd+Backslash | Split view |
| Cmd+Shift+M | Focus mode |
| Cmd+Plus, Cmd+Minus and Cmd+0 | Zoom in, zoom out and reset zoom |
| Cmd+Shift+Space | Global shortcut. Brings rustyex to the front and opens the palette. Ctrl+Shift+Space on Linux and Windows. |

In the inbox, J and K move, E marks a space as done, H opens Remind me, R opens a quick reply and Enter opens the space.

## Privacy and local data

- Your token stays on your machine and goes only to Webex hosts.
- The client secret and the token live in the macOS Keychain in release builds. Linux uses the Secret Service and Windows uses the Credential Manager.
- Messages are cached in a local SQLite database.
- Call transcripts, summaries, rewrite, translation and Ask run on your computer. The app downloads the models only after you click Download.
- Pins, snippets, rules, folders, VIP people, status text and out of office stay on your computer. The public Webex API has no field for them.
- Spotlight holds names only and rustyex removes them at logout.
- Link previews are off by default.

[docs/FEATURES.md](docs/FEATURES.md#privacy-and-local-processing) has the details.

## Install

### macOS

Download the latest `.dmg` from the [releases page](https://github.com/rustyex/rustyex/releases/latest). It runs on Macs with Apple silicon.

The app is not signed with an Apple Developer ID yet, so macOS blocks it on the first start.

1. Drag rustyex to Applications.
2. Right-click rustyex and choose Open, then confirm.
3. If macOS still blocks it, open System Settings, Privacy and Security, and select Open Anyway.

### Windows

Download the `x64-setup.exe` from the [releases page](https://github.com/rustyex/rustyex/releases/latest) and run it. The installer is not signed yet, so Windows SmartScreen warns on the first start. Select More info, then Run anyway.

### Linux

The [releases page](https://github.com/rustyex/rustyex/releases/latest) has a deb package and an AppImage for x86-64.

- On Debian and Ubuntu, run `sudo apt install ./rustyex_0.2.0_amd64.deb`.
- On other systems, make the AppImage executable with `chmod +x rustyex_0.2.0_amd64.AppImage` and start it.

The Linux and Windows versions are new and less tested than the Mac version. [docs/PLATFORMS.md](docs/PLATFORMS.md) lists what works on each system. [docs/PORTING.md](docs/PORTING.md) has the open problems.

### Build from source

1. Install Rust, Node and pnpm.
2. Clone the repository and open its folder.
3. Run `pnpm install`.
4. Run `pnpm tauri dev` to start the app. Run `pnpm tauri build` to create an app bundle.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has the checks, the release steps and the build flags.

## First login

Webex requires a client secret for the login, so you need your own Webex integration.

1. Open https://developer.webex.com/my-apps and create a new integration.
2. Add these three redirect URIs.
   - `http://127.0.0.1:47821/callback`
   - `http://127.0.0.1:47822/callback`
   - `http://127.0.0.1:47823/callback`
3. Select these scopes. They are `spark:all`, `spark:kms`, `meeting:schedules_read`, `meeting:schedules_write`, `meeting:preferences_read` and `meeting:recordings_read`.
   - Optional, for Webex transcripts of past meetings. Add `meeting:transcripts_read`.
   - Optional, for Webex AI summaries of past meetings. Add `meeting:summaries_read`.
   - After you add an optional scope, open the login setup, tick the scope and log in again. Webex rejects a login that asks for a scope the integration lacks, so rustyex asks for these two only when you tick them. Without a scope, the transcript and summary lists show a short hint.
4. Copy the client ID and the client secret.
5. Start rustyex. The login screen opens the setup with the same steps. Paste both values and select Save.
6. Select **Log in with Webex** and sign in in your browser.

After the first login a short welcome sheet explains the app, the optional SDK file and the global shortcut. It shows once. Settings, General has Show the welcome again.

rustyex keeps the client secret in the macOS Keychain. You can also log in with a personal access token. Use the link "Use an access token" on the login screen.

<p align="center">
  <a href="docs/screenshots/welcome.png"><img src="docs/screenshots/welcome.webp" alt="The welcome sheet after the first login" width="600"></a>
</p>

## The Webex SDK file

Calls open in the Webex app by default. The default build has no Cisco code.

In-app features need the Webex JS SDK, which carries terms that are not open source. You install the SDK file yourself in Settings, Meetings, and rustyex loads it at run time. The file unlocks these features.

- Video and audio calls inside the app, with lobby admit and a live transcript.
- A small incoming call window at the bottom right of the screen, a dock bounce or taskbar flash while a call rings, and a notification for a missed call.
- Video backgrounds, raise hand and reactions in calls.
- Audio drop in from a space.
- Reactions, flags, notification levels and read markers synced with Webex.
- Favorites, search across all of Webex and space and team avatars.

Settings, Advanced has an install helper for the file. It names the folder and the file name, opens the folder in Finder or the file manager and checks the file after you placed it. rustyex never downloads the SDK. Settings, Advanced also has a Webex SDK status section. It shows for each SDK feature whether it is active, not available without the SDK or failed, with the time and a short reason of the last failure. Copy diagnostics copies a plain text report without names, ids, tokens or message text.

[docs/SDK.md](docs/SDK.md) explains how to add the file. [docs/SDK-FEATURES.md](docs/SDK-FEATURES.md) lists the SDK features. [docs/LICENSING.md](docs/LICENSING.md) has the license review. Developers build with the SDK through `RUSTYEX_SDK=bundled`.

## MCP server

An MCP server inside the app lets AI agents such as Claude Desktop and Claude Code list your spaces, read and search messages, look up people and plan meetings. With your approval they can also send messages and schedule, change or cancel meetings. The server is off by default, listens on 127.0.0.1 only and needs a bearer token. Settings, Integrations has the token, the config for both clients and an activity log. See [docs/MCP.md](docs/MCP.md).

## Demo mode and development

Run `pnpm dev` and open http://localhost:1420/?demo in a browser. The app then uses fake data and needs no account. Open http://localhost:1420/?demo&welcome=1 for the welcome sheet and http://localhost:1420/?demo&sdk=missing for the SDK helper without a file. Open http://localhost:1420/?demo&large=1 for a large account with 2000 spaces, 300 people and one space with 50000 messages. Run `pnpm e2e` for the end-to-end smoke tests of demo mode. Install the browser once with `pnpm exec playwright install chromium`.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has the demo flags, the checks and the release steps.

### Project layout

- `crates/webex-api` has the REST client and the Mercury websocket for live events.
- `crates/rustyex-core` has the SQLite cache, full text search, sync and settings.
- `crates/rustyex-transcribe` has the on-device speech to text.
- `crates/rustyex-llm` has the local language model for summaries.
- `crates/rustyex-mcp` has the MCP server and the stdio bridge for AI agents.
- `src-tauri` has the Tauri commands.
- `src` has the Svelte UI.
- `docs` has the design document, the licensing review, the benchmark and the brand files.
- `website` has the project website at https://rustyex.com.

## FAQ

**Does it work on Windows or Linux?**
Yes. CI builds installers for both on every change. These versions are new and less tested than the Mac version. See [docs/PLATFORMS.md](docs/PLATFORMS.md).

**Why do I need my own integration?**
Webex requires a client secret for the login. A shared secret in an open source app would be public.

**Is it official?**
No. rustyex is an independent project and has no link to Cisco.

## Contributing

Open an issue before you start a larger change. Run the checks in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) before you open a pull request.

## License

rustyex is licensed under the MIT License. See [LICENSE](LICENSE).

The optional Webex JS SDK is Cisco code under Cisco terms and is not part of this license. See [docs/LICENSING.md](docs/LICENSING.md) for the review of third-party code and models.

---

<p align="center"><sub>rustyex is not affiliated with Cisco. Webex is a trademark of Cisco.</sub></p>
