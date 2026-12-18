<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rustyex_lockup_dark.svg">
    <img src="docs/brand/rustyex_lockup.svg" alt="rustyex logo" width="420">
  </picture>
</p>

<p align="center"><b>A fast, native desktop client for Webex.</b></p>

<p align="center">
  <img alt="Platform macOS" src="https://img.shields.io/badge/platform-macOS-1f1f23?logo=apple&logoColor=white">
  <img alt="Built with Rust and Tauri" src="https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri%202-c8693a?logo=rust&logoColor=white">
  <img alt="Svelte 5" src="https://img.shields.io/badge/UI-Svelte%205-1f1f23?logo=svelte&logoColor=ff3e00">
  <img alt="Status early development" src="https://img.shields.io/badge/status-early%20development-c8693a">
  <a href="https://github.com/rustyex/rustyex/releases/latest"><img alt="Release 0.1.0 preview" src="https://img.shields.io/badge/release-0.1.0%20preview-1f1f23"></a>
</p>

<p align="center">
  <a href="https://rustyex.com">Website</a> ·
  <a href="https://github.com/rustyex/rustyex/releases/latest">Download</a> ·
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

<p align="center">
  <picture>
    <img src="docs/screenshots/messaging-dark.png" alt="rustyex showing a space with messages, files and reactions" width="900">
  </picture>
</p>

> **Unofficial.** rustyex is an independent project. It is not affiliated with, endorsed by or sponsored by Cisco. Webex is a trademark of Cisco.

rustyex is an open source desktop client for Webex messaging, meetings and calls. It is written in Rust with Tauri 2 and Svelte 5. It keeps a local cache of your messages, so spaces open fast and search works across your whole history.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/call-transcript.png" alt="A video call with a live transcript panel"><br><sub>A call with a live transcript</sub></td>
    <td width="50%"><img src="docs/screenshots/file-viewer.png" alt="The file viewer showing a PDF"><br><sub>The file viewer with a PDF</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/meetings-week.png" alt="The meetings week calendar"><br><sub>The week calendar for meetings</sub></td>
    <td width="50%"><img src="docs/screenshots/emoji-picker.png" alt="The emoji picker next to the composer"><br><sub>The emoji picker</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/settings.png" alt="The settings dialog on the Appearance tab" width="60%"><br><sub>Settings</sub></td>
  </tr>
</table>

All screenshots show demo mode with fake data.

## Features

### Messaging

- Spaces, direct messages, threads, mentions and saved messages.
- A local cache with full text search.
- Reactions, drafts, scheduled sending, forwarding and adaptive cards. A click on a reaction shows who reacted and when.
- Local folders. Create, rename and delete them from the room list, and move spaces into them.
- Saved filters for the room list, such as unread, mentions, direct, a folder or a text query.
- An inbox with the unread messages of all spaces, newest first, with jump to message and mark as read.
- Reminders on messages with presets and a custom time. A desktop notification fires at the time and the Saved view lists them.
- Notification levels per space, a dock badge and Do not disturb.
- Quiet hours. Pick days and a time range in Settings, Notifications. They mute notifications, reminders and the ring tone like Do not disturb, and a moon shows on your avatar. The schedule stays on your Mac.
- VIP people. Mark a person as VIP in the person menu or the profile card. VIP messages get through quiet hours and Do not disturb when you allow it, and a VIP chip in the room list shows your VIP spaces.
- Grouped notifications. Notifications group per space and show the sender avatar. A mention or a VIP message asks macOS for the time sensitive level, which needs a signed app with the entitlement.
- Notification sound per space. The space menu picks a macOS system sound or a built in tone.
- Focus mode. Pick folders and keep your VIP people. While it is on, the room list, the badge, the menu bar count and notifications show only those. Toggle it from the menu bar, the command palette or Cmd+Shift+M. An optional end time turns it off.
- A menu bar item with the unread count and the next meeting. Its menu has Open, Join, New message, a Quiet hours switch and Quit.
- A global shortcut that brings rustyex to the front and opens the command palette. The default is Cmd+Shift+Space on macOS and Ctrl+Shift+Space on Linux and Windows. Change it in Settings, General.
- Presence of your contacts and your own availability with a duration. The avatar menu groups the durations in a submenu for Do not disturb and Away.
- A line under the message list that shows who types. rustyex receives typing events and never sends them.
- Name suggestion in direct spaces. After Hi, Hello or Hallo, Tab adds the first name of the other person.
- A bookmarks bar for each space. You keep links under the header. They stay on your Mac.
- Keyboard triage in the inbox. J and K move, E marks the space as done, H opens Remind me, R opens a quick reply and Enter opens the space. A footer shows the keys.
- Archive a space until new activity. The space menu has Archive until new activity. The space leaves the list and comes back with its next message. The Archived filter lists them. Low priority puts a space at the bottom of the list with no badge. Both stay on your Mac.
- Composer snippets. A semicolon starts a snippet search. Placeholders are {date}, {time}, {clipboard} and {name}. Settings, Messaging manages the snippets.
- Remind me if nobody replies. The Remind me menu on a sent message has presets. If nobody replies by then, rustyex notifies you. The Unanswered tab of the inbox lists your messages with a question that got no reply.
- Local pins. The message menu has Pin on this Mac. The Pinned tab of a space lists them and jumps to the message. Pins stay on your Mac and other people do not see them.
- Local rules for spaces. Settings, Messaging has a rule list. A rule checks the name or the type of a space and moves it to a folder, mutes it, mutes it on weekends or sets the notification level. Rules run at the start, for each new space and when the day changes. Webex does not know them.
- Link previews. Off by default. After you turn them on in Settings, Messaging, a small card with title, description and image shows under a message with a link. Rust loads the page with a 5 second timeout and size limits and skips private and local network addresses. Cards stay in memory.
- Inline reply from a notification. In an installed app bundle, a message notification has a Reply button with a text field. The reply goes to the outbox of the same space or thread. A run without a bundle shows a plain notification.
- Voice clips. The microphone button in the composer records a clip with a live waveform and the length, and sends it as an audio file. Audio attachments play inline.
- Announcement mode. Moderators turn it on in the space menu. Members then see a note instead of the composer. Moderators can also try to delete messages of other people.
- A People view with a local contacts list. You group your contacts and see their presence. The list stays on your Mac.
- A status text and a scheduled out of office. Both stay on your Mac because the public Webex API has no field for them. The avatar shows a plane during the schedule. An automatic reply in direct spaces is off until you turn it on.
- Launch at login. Settings, General has a switch, off by default. It uses the official Tauri autostart plugin.
- Keep running after the window closes. The close button hides the window and rustyex stays in the menu bar. A click on the dock icon shows it again. Cmd+Q and Quit in the menu bar end the app. The setting is on by default and you can turn it off in Settings, General.
- Repair local data. Settings, Advanced rebuilds the search index, counts unread again from the cache, compares the read state with Webex and shows the result of each step. A second action clears the message cache after a confirmation.
- Sort options for the room list. A button next to New offers recent activity, unread first, name and manual order. In manual order you drag a space to a new place inside its group, or press Alt+Shift+Up or Down. rustyex remembers the choice.
- A command palette and keyboard shortcuts. They use Cmd on macOS and Ctrl on Linux and Windows.
- A split view to read two spaces side by side. Open it from the space menu, the command palette or Cmd+Backslash. Each pane has its own header, messages and composer. You can drag the divider, and the app remembers the split.
- Undo send. A new text message waits a few seconds in the outbox. You can change the delay or turn it off in Settings.
- Spotlight search on macOS. Spaces and people show in Spotlight through Core Spotlight. A click on a result opens the space or the person in rustyex. The index holds names only, stays on the Mac and is removed at logout. A switch in Settings, General turns it off.
- A link scheme for launchers. `rustyex://space/<id>`, `person?email=`, `compose?space=&text=`, `join?link=` and `search?q=` open the matching place from Raycast, Alfred and Shortcuts. A compose link only fills the draft and never sends. See docs/DEVELOPMENT.md.
- Open a space in its own window from the space menu or the command palette. The window has the message list and the composer and stays in sync with the main window.
- Session health. rustyex refreshes the OAuth token in the background. When the refresh keeps failing or the session ends, a banner with a Log in again button shows at the top.
- Copy link in the message menu, jump to a date, and export of a space to Markdown or JSON from the space menu.
- A profile card on every name and avatar, with personal room, local time, manager and location.
- Favorites. With the Webex SDK installed, the spaces you star in Webex show in a Favorites section at the top of the room list. The space menu adds or removes a favorite, and Webex gets the change. Untested against the real Webex service.
- Search all of Webex. With the Webex SDK installed, the search panel can ask the Webex search service after the local search. It adds the messages that your cache lacks. Untested against the real Webex service.
- Space and team avatars. With the Webex SDK installed, rustyex shows the avatar that people set for a space. A team shows the avatar of its General space. The SDK also marks the General space exactly. Without the SDK you see the initials. This is untested against the real Webex service.

### Meetings and calls

- A meetings view with a week calendar. You can schedule, edit and cancel meetings and open recordings.
- Live captions over a call. The Captions button shows the last two lines of the local transcript with the speaker name.
- Webex transcripts and AI summaries for past meetings. They show in the Recordings tab and in the Transcript and summary action of a meeting. They need optional scopes. See the login steps.
- A reminder one minute before a meeting. Focus the window within 10 seconds to join in rustyex.
- Join, Meet and Start meeting open the meeting in the Webex app.
- Meetings from your Mac calendar. After you agree, rustyex finds Webex, Zoom, Teams and Google Meet links in your events and adds a Join button. It reads the calendar on your Mac only.
- Meeting suggestion. A chat that mentions a meeting with a day or a time shows Schedule a meeting above the composer. The local language model fills the meeting form with title, day, time and people. You confirm.
- Audio drop in from a space. The headphones button in the space header joins the meeting with the microphone on and the camera off. Without the Webex SDK it opens the space in the Webex app.
- Raise hand and reactions in calls. The participant list shows raised hands first. These use the Webex SDK.
- Video and audio calls inside the app, with lobby admit and a live transcript. These need the Webex SDK, which you can install in Settings, Meetings.
- Live SDK events without the Origin problem. The Mercury socket of the Webex SDK first opens in the webview. When Webex refuses it, later sockets open in Rust without an Origin header. ui.log shows the connect, failure and close of each socket with the host and the close code. This is untested against the real Webex service.
- Video backgrounds with blur and images, in the pre-join preview and in calls. They use the Cisco SDK effect. The effect loads its model from models.intelligence.webex.com with the user's access token, as the official Webex app does.
- A Calling view with a dial pad and call history. It runs on mock data for now, because the Webex Calling SDK is not added yet.

### Files

- A Files tab for each space.
- Drag an attachment out of the message list into Finder or another app.
- A viewer for PDFs, images and text files.

### AI agents

- An MCP server inside the app. AI agents such as Claude Desktop and Claude Code can list your spaces, read and search messages, look up people, list your meetings and Mac calendar events and find free time to plan meetings. With your approval they can also send messages and schedule, change or cancel meetings. The server is off by default, listens on 127.0.0.1 only and needs a bearer token. Each write tool asks every time, or you set it to always allow or off. Settings, Integrations has the token, the config for Claude Desktop and Claude Code and an activity log. See [docs/MCP.md](docs/MCP.md).

### Privacy and local processing

- Your token stays on your machine and goes only to Webex hosts.
- The client secret and the token live in the macOS Keychain in release builds.
- Messages are cached in a local SQLite database.
- Search covers your saved local transcripts. A result opens the transcript at the line.
- Call transcripts run on your computer with a Parakeet speech model. The app downloads the model once, on demand.
- Summaries run on your computer with a Qwen3 4B language model through llama.cpp and Metal. The Summarize button on a saved transcript writes a summary, decisions and action items with owners and saves the Markdown next to the transcript. The Summarize button in the space header offers the unread messages, the last hour, the last day and the last week. The sparkles button in a thread summarizes the thread. Both use the cached messages only. The Rewrite button in the composer fixes spelling or makes the draft shorter, more formal or more friendly. You review the result before it replaces the draft and you can undo it. Translate in the message menu shows a translation below the message, in the language of the app or the language that you pick in Settings, Advanced. Translations stay in memory. Ask in the search panel answers a question from your cached messages. It finds up to 60 messages with the search index and the local model answers from them. Each claim carries a number that jumps to the message. When the messages do not answer, the answer says so. You can cancel while it writes. The model is about 2.5 GB. The app downloads it only after you click Download in Settings, Advanced.

### Look and feel

- Light and dark themes that follow the system.
- Four color themes called copper, soft, midnight and catppuccin.
- Comfortable and compact density and an adjustable text size.
- A liquid glass look in the style of macOS 26. The top bar, rail, menus, dialogs, command palette, toasts, composer and call controls are glass. The message list stays solid.
- Reduce transparency in Settings, Appearance. It also follows the system setting. Every surface turns solid.
- Accessibility. The app passes the axe-core rules in the demo views, in light and dark themes. Menus, dialogs and tab lists work with the keyboard. The app follows the system settings for reduced motion, reduced transparency and increased contrast. Under reduced motion, overlays fade in and nothing moves. Message lists and toasts announce new content to screen readers.
- An optional translucent window. On macOS 26 and newer it uses the Liquid Glass material of AppKit. Older versions use the sidebar material. A second option uses the system accent color. Both are off by default.

## Platforms

rustyex is built and tested on macOS 13 and newer. The Rust code passed clippy and the tests in a Linux container in phase 2 of the port. It passes clippy in a Windows cross check on a Mac. CI is set up for all three systems, but the Linux and Windows jobs have not passed yet. No one has run rustyex on a Linux or Windows desktop yet. [docs/PORTING.md](docs/PORTING.md) has the details and the open problems.

### macOS

Every feature in this README works on macOS.

### Linux

Linux has code for these parts.

- Messaging, search, the local cache, live transcription and the local language model on the CPU.
- Notifications with a Reply button. Reply opens the message, because Linux notifications have no text field.
- The list of audio devices. It is read only.
- Voice clips. rustyex records in Rust through ALSA when WebKitGTK cannot record.
- The native window frame, the tray item, launch at login and the global shortcut on X11.
- Export of a space to the Downloads folder.
- A second launch brings the running window to the front.
- Secrets in the Secret Service, for example GNOME Keyring or KWallet.
- Bundle targets for deb and AppImage. CI builds both as a debug build and keeps them as a workflow artifact for 7 days. This has not run in CI yet.

These parts do not work on Linux.

- Meetings from the Mac calendar.
- A text field for the reply in a notification.
- Switching the audio devices.
- Quick Look and copying a file to the clipboard. Copying the text of a text file works.
- The translucent window.
- The global shortcut on Wayland.
- Calls in rustyex depend on the media support of WebKitGTK and are untested.

### Windows

Windows has code for these parts.

- Messaging, search, the local cache, live transcription and the local language model on the CPU.
- Notifications as toasts with a Reply button. Reply opens the message.
- The list of audio devices through WASAPI. It is read only.
- Voice clips. WebView2 records, and rustyex uses its own recorder when WebView2 fails.
- The native title bar, the tray item, launch at login and the global shortcut.
- Export of a space to the Downloads folder.
- A second launch brings the running window to the front.
- Secrets in the Credential Manager.
- Bundle targets for msi and NSIS. Both ship DirectML.dll next to rustyex.exe. CI builds the NSIS installer as a debug build and keeps it as a workflow artifact for 7 days. This has not run in CI yet. A Windows build needs `node scripts/stage-directml.mjs` first. [docs/PORTING.md](docs/PORTING.md) has the steps.

These parts do not work on Windows.

- Meetings from the Mac calendar.
- A text field for the reply in a notification.
- Switching the audio devices.
- Quick Look and copying a file to the clipboard. Copying the text of a text file works.
- The translucent window.
- A badge with the unread count on the taskbar. The tray tooltip shows the count.

## Getting started

### Download

Download the latest `.dmg` from the [releases page](https://github.com/rustyex/rustyex/releases/latest). It runs on Macs with Apple silicon.

The app is not signed with an Apple Developer ID yet, so macOS blocks it on the first start.

1. Drag rustyex to Applications.
2. Right-click rustyex and choose Open, then confirm.
3. If macOS still blocks it, open System Settings, Privacy and Security, and select Open Anyway.

### Build from source

1. Install Rust, Node and pnpm.
2. Clone the repository and open its folder.
3. Run `pnpm install`.
4. Run `pnpm tauri dev` to start the app. Run `pnpm tauri build` to create an app bundle.

### Log in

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
5. Start rustyex, open the setup on the login screen and paste both values.
6. Select **Log in with Webex** and sign in in your browser.

rustyex keeps the client secret in the macOS Keychain. You can also log in with a personal access token. Use the link "Use an access token" on the login screen.

### Calls and the Webex JS SDK

Calls open in the Webex app by default. The default build has no Cisco code. In-app calls need the Webex JS SDK, which carries terms that are not open source. You install the SDK file yourself and rustyex loads it at run time. See [docs/SDK.md](docs/SDK.md) to add it and [docs/LICENSING.md](docs/LICENSING.md) for the license review. Developers build with the SDK through `RUSTYEX_SDK=bundled`. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

### Demo mode

Run `pnpm dev` and open http://localhost:1420/?demo in a browser. The app then uses fake data and needs no account. Add flags to the address to open specific views. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the list.

Run `pnpm e2e` for the end-to-end smoke tests of demo mode. Playwright starts the vite dev server on a free port and runs 15 tests in headless Chromium. Install the browser once with `pnpm exec playwright install chromium`. The tests cover spaces, sending, the reaction popover, the settings tabs, the room filters, the command palette, inbox triage, snippets, favorites, focus mode, search, threads and the compose and join links. A test fails when the page throws an error.

## Project layout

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
Partly. The code builds for Linux and Windows, but no one has run it on a real desktop yet. The section [Platforms](#platforms) lists what works on each system.

**Why do I need my own integration?**
Webex requires a client secret for the login. A shared secret in an open source app would be public.

**Is it official?**
No. rustyex is an independent project and has no link to Cisco.

## Contributing

Open an issue before you start a larger change. Run the checks in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) before you open a pull request.

## License

rustyex is licensed under either of these licenses, at your option.

- Apache License, Version 2.0, in [LICENSE-APACHE](LICENSE-APACHE)
- MIT License, in [LICENSE-MIT](LICENSE-MIT)

Unless you state otherwise, any contribution that you submit for inclusion in rustyex is dual licensed as above, as defined in the Apache-2.0 license, without any additional terms or conditions.

The optional Webex JS SDK is Cisco code under Cisco terms and is not part of this license. See [docs/LICENSING.md](docs/LICENSING.md) for the review of third-party code and models.

---

<p align="center"><sub>rustyex is not affiliated with Cisco. Webex is a trademark of Cisco.</sub></p>
