# Features

This file lists what rustyex does, grouped by area. The [README](../README.md) has the short overview.

## Messaging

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
- A link scheme for launchers. `rustyex://space/<id>`, `person?email=`, `compose?space=&text=`, `join?link=` and `search?q=` open the matching place from Raycast, Alfred and Shortcuts. A compose link only fills the draft and never sends. See [DEVELOPMENT.md](DEVELOPMENT.md).
- Open a space in its own window from the space menu or the command palette. The window has the message list and the composer and stays in sync with the main window.
- Session health. rustyex refreshes the OAuth token in the background. When the refresh keeps failing or the session ends, a banner with a Log in again button shows at the top.
- Copy link in the message menu, jump to a date, and export of a space to Markdown or JSON from the space menu.
- A profile card on every name and avatar, with personal room, local time, manager and location.
- Favorites. With the Webex SDK installed, the spaces you star in Webex show in a Favorites section at the top of the room list. The space menu adds or removes a favorite, and Webex gets the change. Untested against the real Webex service.
- Search all of Webex. With the Webex SDK installed, the search panel can ask the Webex search service after the local search. It adds the messages that your cache lacks. Untested against the real Webex service.
- Space and team avatars. With the Webex SDK installed, rustyex shows the avatar that people set for a space. A team shows the avatar of its General space. The SDK also marks the General space exactly. Without the SDK you see the initials. This is untested against the real Webex service.
- Seen by. With the Webex SDK installed, a row under the newest message each person read shows a check mark, their avatars and a text such as "Seen by Anna, Ben and 3 others". A click lists all readers. The author of a message is not listed under it.

## Meetings and calls

- A meetings view with a week calendar. You can schedule, edit and cancel meetings and open recordings.
- Live captions over a call. The Captions button shows the last two lines of the local transcript with the speaker name.
- Webex transcripts and AI summaries for past meetings. They show in the Recordings tab and in the Transcript and summary action of a meeting. They need optional scopes. See the login steps in the [README](../README.md#first-login).
- A reminder one minute before a meeting. Focus the window within 10 seconds to join in rustyex.
- Join, Meet and Start meeting open the meeting in the Webex app.
- Meetings from your Mac calendar. After you agree, rustyex finds Webex, Zoom, Teams and Google Meet links in your events and adds a Join button. It reads the calendar on your Mac only.
- Meeting suggestion. A chat that mentions a meeting with a day or a time shows Schedule a meeting above the composer. The local language model fills the meeting form with title, day, time and people. You confirm.
- Audio drop in from a space. The headphones button in the space header joins the meeting with the microphone on and the camera off. Without the Webex SDK it opens the space in the Webex app.
- Raise hand and reactions in calls. The participant list shows raised hands first. These use the Webex SDK.
- Video and audio calls inside the app, with lobby admit and a live transcript. These need the Webex SDK. Settings, Advanced shows a command for macOS, Linux or Windows with a copy button that downloads the SDK file from npm and puts it in the right folder.
- Live SDK events without the Origin problem. The Mercury socket of the Webex SDK first opens in the webview. When Webex refuses it, later sockets open in Rust without an Origin header. ui.log shows the connect, failure and close of each socket with the host and the close code. This is untested against the real Webex service.
- Video backgrounds with blur and images, in the pre-join preview and in calls. They use the Cisco SDK effect. The effect loads its model from models.intelligence.webex.com with the user's access token, as the official Webex app does.
- A Calling view with a dial pad and call history. It runs on mock data for now, because the Webex Calling SDK is not added yet.

## Files

- A Files tab for each space.
- Drag an attachment out of the message list into Finder or another app.
- A viewer for PDFs, images and text files.

## AI agents

- An MCP server inside the app. AI agents such as Claude Desktop and Claude Code can list your spaces, read and search messages, look up people, list your meetings and Mac calendar events and find free time to plan meetings. With your approval they can also send messages and schedule, change or cancel meetings. The server is off by default, listens on 127.0.0.1 only and needs a bearer token. Each write tool asks every time, or you set it to always allow or off. Settings, Integrations has the token, the config for Claude Desktop and Claude Code and an activity log. See [docs/MCP.md](MCP.md).

## Privacy and local processing

- Your token stays on your machine and goes only to Webex hosts.
- The client secret and the token live in the macOS Keychain in release builds.
- Messages are cached in a local SQLite database.
- Search covers your saved local transcripts. A result opens the transcript at the line.
- Call transcripts run on your computer with a Parakeet speech model. The app downloads the model once, on demand.
- Summaries run on your computer with a Qwen3 4B language model through llama.cpp and Metal. The Summarize button on a saved transcript writes a summary, decisions and action items with owners and saves the Markdown next to the transcript. The Summarize button in the space header offers the unread messages, the last hour, the last day and the last week. The sparkles button in a thread summarizes the thread. Both use the cached messages only. The Rewrite button in the composer fixes spelling or makes the draft shorter, more formal or more friendly. You review the result before it replaces the draft and you can undo it. Translate in the message menu shows a translation below the message, in the language of the app or the language that you pick in Settings, Advanced. Translations stay in memory. Ask in the search panel answers a question from your cached messages. It finds up to 60 messages with the search index and the local model answers from them. Each claim carries a number that jumps to the message. When the messages do not answer, the answer says so. You can cancel while it writes. The model is about 2.5 GB. The app downloads it only after you click Download in Settings, Advanced.

## Look and feel

- Light and dark themes that follow the system.
- Four color themes called copper, soft, midnight and catppuccin.
- Comfortable and compact density and an adjustable text size.
- A liquid glass look in the style of macOS 26. The top bar, rail, menus, dialogs, command palette, toasts, composer and call controls are glass. The message list stays solid.
- Reduce transparency in Settings, Appearance. It also follows the system setting. Every surface turns solid.
- Accessibility. The app passes the axe-core rules in the demo views, in light and dark themes. Menus, dialogs and tab lists work with the keyboard. The app follows the system settings for reduced motion, reduced transparency and increased contrast. Under reduced motion, overlays fade in and nothing moves. Message lists and toasts announce new content to screen readers.
- An optional translucent window. On macOS 26 and newer it uses the Liquid Glass material of AppKit. Older versions use the sidebar material. A second option uses the system accent color. Both are off by default.
