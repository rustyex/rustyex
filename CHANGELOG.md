# Changelog

## Unreleased

- Liquid glass look. The top bar, the nav rail, the space header, menus, dropdowns, popovers, the command palette, the search panel, dialogs, toasts, the composer and the call controls draw a glass material. The material has a blur with saturation, a light sheen from the top, a soft inner glow, a thin rim light and layered shadows. Radii are larger. The message list, file cards and video tiles stay solid. Text keeps WCAG AA contrast. The new test src/styles/glassContrast.test.ts checks every color theme on the light and dark side over white, black, mid gray and the page colors. The soft and midnight themes use a higher opacity.
- Reduce transparency. Settings, Appearance has the new switch Reduce transparency. rustyex also follows the system setting prefers-reduced-transparency. Both make every surface solid and turn the window material off. The settings file has the new key reduceTransparency.
- Translucent window. The setting Translucent sidebar is now Translucent window. On macOS 26 and newer the window material is Liquid Glass from NSGlassEffectView through Tauri and window-vibrancy. Older versions use the sidebar material as before. This is not tested on a real macOS 26 window yet.
- Launch at login. Settings, General has the switch Open rustyex at login. It is off by default. The Tauri autostart plugin writes a login item. The switch reads the state from the system each time the dialog opens, because the user can remove the item in System Settings.
- Keep running after the window closes. The new setting keepRunning is on by default. The close button and Cmd+W hide the window. A click on the dock icon shows it again through the macOS reopen event. Cmd+Q and Quit in the menu bar end the app. The settings change takes effect at once.
- Repair local data. Settings, Advanced has a Repair local data action with three steps and a result for each. It rebuilds the three search indexes with the FTS5 rebuild command, counts unread again and compares the read markers with Webex through the existing read bridge. A space without a read marker gets one, because it would show its whole history as unread. Without the Webex SDK the third step shows Skipped. Clear message cache deletes the cached messages, files, reactions and seen marks after a confirmation and resets the sync state so that the history loads again. Spaces, people, read markers, drafts, the outbox and saved items stay. The commands are repair_info, repair_rebuild_search, repair_recount_unread and repair_clear_cache. They call no Webex endpoint.
- Sort options for the room list. A button in the room list header sets recent activity, unread first, name or manual order. The settings keep roomSort and roomOrder. Manual order moves a space by drag and drop inside its group or with Alt+Shift+Up and Down. A new space goes to the top of its group until you move it. The keyboard navigation and the split menu follow the same order.
- Window vibrancy and the system accent color. Settings, Appearance has Translucent sidebar and Use the system accent color. Both are off by default. The window is now transparent and the Tauri macOS private API is on, which macOS needs for window materials. The page paints an opaque background until the sidebar material is on. The accent color uses the CSS keyword AccentColor and falls back to the color theme where the keyword is missing. The four color themes keep working. The demo in a browser shows a fake desktop behind the page.

- License files. rustyex is licensed under MIT OR Apache-2.0, in LICENSE-MIT and LICENSE-APACHE.
- Announcement mode. The space menu has Turn on announcement mode for moderators, and Space details has a switch. In a space in this mode, members see a note instead of the composer. The cached rooms table has a new column. The call is PUT /rooms/{id} with isAnnouncementOnly and is untested against the real API.
- Delete as moderator. A moderator sees Delete in the message menu of other people. Webex decides if the call is allowed and a failure shows its error. It is untested against the real API.
- @all in the composer works as before. Named groups have no documented syntax in the Messages API, so they are not part of rustyex.
- Meeting suggestion. A chat that mentions a meeting with a day or a time shows Schedule a meeting above the composer. The local model reads the newest 8 messages and finds title, day, time, length and people. The code checks each value and turns a weekday word into a date, so the model does no date math. The meeting form opens with these values and the user confirms. Without the model the form opens with the defaults of the space. The new test a_real_model_finds_meetings runs against the real model.
- People view. The new rail item has Contacts with local groups. You add people from the directory, put them in groups, rename or delete groups and see their presence. A contact in two groups shows in both. Everything stays in local storage on this Mac.
- Status text and scheduled out of office. The public People API has no field for either, so rustyex keeps them on this Mac. The People view sets a status text and a schedule with start, end and message. During the schedule the avatar shows the plane. An automatic reply in direct spaces stays off until you turn it on. It sends the message once per person and run while rustyex runs.

- Local pins. The message menu has Pin on this Mac and Unpin. The new Pinned tab in a space lists the pins, shows the count and jumps to the message. Pins stay on this Mac and the tab says so.
- Local rules for spaces. Settings, Messaging has a rule list. A rule has a condition on the space name or type and one action. The actions are move to a folder, mute, mute on weekends and set the notification level. Rules run when the app starts, when a new space appears and when the day changes. A space that a weekend rule muted gets sound again on Monday.
- Link previews. They are off until you turn them on in Settings, Messaging. The new command fetch_link_preview loads the first link of a message in Rust. It reads the title, description and image from the page head, with a 5 second timeout, a 256 KB page limit and a 400 KB image limit. It follows at most 3 redirects and checks every hop. It refuses private, loopback, link local and local network addresses. The image comes back as a data URL. Cards stay in memory for the session.
- Fixed flaky download tests in rustyex-transcribe and rustyex-llm. Parallel tests could get the same temp folder from the clock. A counter now makes each folder unique.
- Custom top bar. The window has no native title bar text. The bar has back and forward buttons for the spaces and views you visited, also on Cmd+[ and Cmd+]. A search field in the middle opens the command palette and shows the global shortcut. A Join chip shows when a meeting runs or starts within 10 minutes. A New message button sits on the right. The bar drags the window and a double click zooms it. The shortcut chip at the bottom of the room list is gone.
- Inline reply from a notification. In an installed app bundle, a message notification has a Reply button with a text field. The reply goes to the outbox of the same space, or of the same thread. A click on the notification opens the message. rustyex posts these notifications itself through UNUserNotificationCenter, because the Tauri notification plugin has no actions on macOS. A run without an app bundle, such as pnpm tauri dev, shows the plain notification. macOS asks for notification permission on the first message.
- Audio drop in. The headphones button in the space header joins the space meeting at once with the microphone on and the camera off. Without the Webex SDK it opens the space in the Webex app.
- Raise hand and reactions in a call. The Hand button raises or lowers your hand. The Reactions button sends one of eight reactions, which float over the video for a few seconds. The participant list shows raised hands first. They use Members.raiseOrLowerHand and Meeting.sendReaction of the Webex JS SDK and are untested against a real meeting.
- Voice clips. The microphone button in the composer records with the microphone, shows a live waveform and the length, and attaches the clip as an audio file. Audio attachments play inline in the message list with a waveform, a position bar and a download button.

- Ask in the search panel. The Ask tab takes a question and finds up to 60 cached messages with the search index. It extracts keywords, searches each one and ranks the messages by how many keywords they hold. The local model answers from them. Each claim ends with a number like [2] that jumps to the message, and the messages used are listed below the answer. When the messages do not answer, the answer says so. The answer streams and you can cancel. A scope selector limits the search to one space. Nothing leaves the Mac.

- Rewrite in the composer. The sparkles button offers fix spelling, shorter, more formal and more friendly. The result shows for review and replaces the draft only when you click Replace draft. Undo brings the old draft back.
- Translate in the message menu. The translation shows below the original and stays in memory for this session. The language follows the app or the choice in Settings, Advanced.
- Space summaries have time ranges. The Summarize menu in the space header offers unread, the last hour, the last day and the last week. The sparkles button in a thread summarizes the thread.
- Action items of a transcript summary always start with a dash. The prompt shows the form and a check adds missing markers.
- All of this runs on the local language model. Nothing leaves the Mac.
- Meetings from the Mac calendar. The Meetings view has a Mac calendar section. After you agree, rustyex reads your calendar through EventKit and lists events with a Webex, Zoom, Teams or Google Meet link. The Join button opens the link. A denied permission shows a hint and a button for System Settings. Events that match a Webex meeting of your account show only once. The events stay on this Mac.
- Space bookmarks. The link button in the space header opens a bar under the header. You can add, edit, remove and reorder links per space. They stay on this Mac.
- Name suggestion. In a direct space, Hi, Hello or Hallo and a space shows the first name of the other person. Tab adds it.
- Typing indicator. The line Name is typing shows under the message list for 10 seconds. rustyex reads typing events from Mercury and does not send them. The frame shape is untested against the real service.

- Local summaries. The Summarize button on a saved transcript writes a short summary, decisions and action items with owners, and saves them as Markdown next to the transcript. The Summarize unread button in the space header and in the Inbox summarizes the cached unread messages. The text streams in and you can cancel. A local language model does the work. Nothing leaves the Mac.
- The language model is Qwen3 4B in GGUF Q4_K_M, about 2.5 GB, licensed under Apache-2.0. The app downloads it only after you click Download in Settings, Advanced. The file is pinned to one revision and checked with SHA-256. The runtime is llama.cpp with Metal through the new crate rustyex-llm.
- Live captions. The Captions button in the call controls shows the last two lines of the local transcript over the video, with the speaker name. Without a running transcription it asks for consent first, then starts one that you can stop later.
- Search covers saved transcripts. Results list the speaker, the time and the matching line. A result opens the transcript at that line.
- Webex transcripts and AI summaries for past meetings. The Recordings tab lists them, and the Transcript and summary action of a meeting shows the ones for that meeting. They use the Meeting Transcripts and Meeting Summaries APIs and are untested against the real Webex API.
- The login setup has two optional scopes, meeting:transcripts_read and meeting:summaries_read. A missing scope shows a short hint and no error. The README login steps list both.

- Quiet hours. Settings, Notifications has days and a time range. During quiet hours, notifications, meeting reminders and the call ring tone stay off, like Do not disturb. Your avatar shows a moon. The schedule is local and Webex does not know it.
- A menu bar item shows the unread count and the next meeting. Its menu has Open, Join, New message, Quiet hours and Quit.
- The global shortcut is always visible. The sidebar has a small chip with the keys, the tray menu has a Command palette item with the keys, and the palette footer and the shortcut sheet name it.
- A global shortcut brings the window to the front and opens the command palette. The default is Cmd+Shift+Space. Settings, General changes it. Backspace turns it off. The app uses the official Tauri global shortcut plugin.

- Undo send. A new text message waits 5 seconds in the outbox and a toast offers Undo. Undo puts the text back into the composer. Settings, Messaging sets the delay. 0 turns it off. Messages with files go out at once.
- Copy link in the message menu copies the quoted text and the space link. Webex documents no link to a single message.
- Jump to date in the space menu loads older messages until it reaches the day and scrolls there.
- Export as Markdown or JSON in the space menu writes the cached messages with a save dialog. Files stay as links.

- The default build loads the Webex SDK from a file that you install. Settings, Meetings shows the version and size, with the buttons "Check again" and "Remove". Calls, video backgrounds and the extended Webex features then work like in the bundled build. The app reads the file through the Tauri asset protocol with a scope of one file. See docs/SDK.md.

- Folders in the room list can be created, renamed and deleted. Delete has an undo.
- Saved filters for the room list. A filter keeps a chip, a folder and a text query.
- An Inbox view with the unread messages of all spaces. Muted spaces stay out.

- A split view to read two spaces side by side. Open it from the space menu, the command palette or Cmd+Backslash.

## 0.1.0 preview, 2026-12-17

First preview for Macs with Apple silicon. The build is not signed.

- Spaces, direct messages, threads, mentions, saved messages and offline full text search.
- Meetings with a week calendar, scheduling, editing and recordings.
- A file viewer for PDFs, images and text.
- A profile card with personal room, local time and manager.
- Login with your own Webex integration. The client secret lives in the macOS Keychain.
- Join and Meet open the Webex app. In-app calls need the Webex SDK, see docs/SDK.md.
