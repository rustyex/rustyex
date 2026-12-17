# Client ideas for rustyex

This file lists features from other chat clients and power tools that rustyex could adopt. It was written on 2026-12-17. No Webex API was called and no code changed.

## Method and limits

1. We read README.md, CHANGELOG.md and docs/FEATURE-GAPS.md. We skipped everything that rustyex has or that FEATURE-GAPS.md lists.
2. We searched the source folders for snooze, mark as unread, VIP, archive, search operators, snippets and edit history. We found no sign of them. The only hits were the reminder snooze in SavedView.svelte and a Webex room archive field in rooms.ts. A maintainer should confirm each idea against the code before work starts.
3. We read public help pages, changelogs and GitHub issues. Each idea names its source URLs.
4. Demand is hard to measure for closed products. We give numbers where a public tracker or store shows them. Otherwise we say how many clients ship the feature. Treat the demand rating as a rough guide.
5. The Superhuman help center and the Discord help center returned HTTP 403 to the fetch tool. For these two we rely on search result summaries and say so.
6. Access uses these labels. REST means the public Webex REST API. SDK means the Webex JS SDK or Mercury. Local means rustyex code and its SQLite cache. Local model means the Qwen3 runtime that already exists.
7. Effort and value use high, medium and low.

## Ideas already covered

These ideas came up in research and need no work. The row IDs refer to FEATURE-GAPS.md.

- Unread inbox across spaces, as in Slack Unreads and Discord Inbox. The Inbox view has it.
- Saved messages with reminders, as in Slack Later. The Saved view has it.
- Global shortcut and command palette, as in Raycast and Discord Quick Switcher. G10 and the palette have them.
- Scheduled send and undo send, as in Telegram and Superhuman. G05 and the outbox have them.
- Quiet hours and Do not disturb schedules, as in Ferdium. G02 has them.
- Unread summaries, as in Slack Catch Up. G11 has them.
- Folders and saved filters, as in Telegram folders. The room list has them.

## Ideas

### 1. Jump to the next unread space or mention

Problem. Users with many spaces scan the room list for the next bold name. They want one key that takes them to the next thing that needs a reply.

Feature. Add a key for the next unread space and a second key for the next unread space with a mention or a direct message. The key skips muted spaces. The command palette gets the same two actions.

Evidence. Mattermost has Alt+Shift+Up and Down for the next sidebar entry with unread messages and Cmd+Shift+U to find unread channels. See https://docs.mattermost.com/end-user-guide/collaborate/keyboard-shortcuts.html. Zulip has N for the next unread topic. See https://zulip.com/help/keyboard-shortcuts. Element users ask for a version that only counts mentions and direct messages. The request has 8 thumbs up and 2 comments and is open since April 2022. See https://github.com/element-hq/element-web/issues/21876. Another Element discussion asks for a global jump to the next unread message. See https://github.com/element-hq/element-meta/discussions/2935.

Demand. High. Three clients ship it and Element users keep asking.

Effort. Low. The unread and mention state exists in the cache and the keymap exists.

Needs. Local only.

### 2. Search operators

Problem. Users remember who wrote something or where, and the search box only takes words. They want to narrow results without extra clicks.

Feature. Parse from:, in:, to:me, has:link, has:file, has:reaction, before:, after: and on: in the search panel and in the command palette. Add minus for exclusion and quotes for phrases. Show completions for names and spaces as the user types.

Evidence. Slack documents from:, in:, to:, has:, before:, after:, during: and on:, plus quotes, a trailing star and a leading minus. See https://zapier.com/blog/use-slack-search/. Third party guides rank search as a daily power user tool. See https://slack.green/en/blog/slack-search-operators.

Demand. High. Every large chat client ships operators.

Effort. Low. The FTS index and the cache hold sender, space, time and attachment data. The work is a small parser and a query builder.

Needs. Local only.

### 3. Keyboard triage in the Inbox

Problem. Clearing the Inbox needs the mouse. Each item needs a jump, a read and a return.

Feature. Add a triage mode for the Inbox. The keys J and K move the selection. E marks an item done. H opens the reminder presets for the item. R opens a quick reply bar under the item. Enter opens the space. Esc marks a group as read, as Slack does.

Evidence. Superhuman builds its product on keyboard triage with Done, Remind me and reply keys. See https://superhuman.com/products/mail/shortcuts and https://blog.superhuman.com/the-fastest-way-to-inbox-zero-a-single-coaching-session/. Slack lets users step through the Unreads view with arrow keys and mark a group read with Esc. See https://slack.com/help/articles/226410907-View-all-your-unread-messages. Slack mark all read has an undo. rustyex can copy that.

Demand. High among power users. Superhuman charges a premium for this flow.

Effort. Medium. The Inbox, the reminder presets and the outbox exist. The work is focus handling, a quick reply bar and key hints.

Needs. Local only.

### 4. Mark as unread

Problem. A user opens a message, cannot answer yet and loses it. They want the space to look unread again.

Feature. Add Mark as unread from here to the message menu, with Shift+U as a key. The space shows as unread and the Inbox lists it. Store the mark in the cache.

Evidence. Zulip has Mark as unread from here and Shift+U. See https://zulip.com/help/marking-messages-as-unread. Mattermost uses Alt plus a click on a channel. See https://docs.mattermost.com/end-user-guide/collaborate/keyboard-shortcuts.html. Slack uses Option plus a click. Discord uses Option+Return. See https://www.keychron.com/blogs/news/discord-keyboard-shortcuts.

Demand. High. Four clients ship it.

Effort. Low. A local mark needs a column in the cache and a filter in the Inbox. It does not sync to the Webex app. An SDK sync can follow later.

Needs. Local only, with optional SDK sync.

### 5. VIP people

Problem. Quiet hours and Do not disturb silence everything. A user wants the boss and the on call partner to get through. They also want one list of messages from these people.

Feature. Mark people as VIP in the profile card or the People view. VIP messages ignore quiet hours and mute rules when the user allows it. A VIP chip in the Inbox and in saved filters shows only their messages.

Evidence. Superhuman has a VIP split for key people and shows their mail first. See https://help.superhuman.com/hc/en-us/articles/38458392810643-Default-Split-Inbox and https://blog.superhuman.com/how-to-split-your-inbox-in-superhuman/. Beeper keeps a Low Priority space that mutes everything except mentions and replies. See https://help.beeper.com/en_US/quick-references/inbox-tips-and-tricks-all-apps-guide. The VIP exception for quiet hours is our own idea.

Demand. Medium. Priority senders are a common request for email, and chat clients ship it less.

Effort. Low. rustyex already has a local contact list, quiet hours and saved filters.

Needs. Local only.

### 6. Deep links for launchers

Problem. Raycast and Alfred users want to open a space, start a message or set a status from the launcher.

Feature. Register a rustyex:// URL scheme. Support open space, open message, new message to a person, search with a query and toggle Do not disturb. Document the scheme so that Raycast and Alfred scripts can use it.

Evidence. The Raycast Slack extension has 380,813 installs. Its commands are Open Channel, Search Messages, Send Message, Open Unread Messages, Set Snooze, Set Presence and Set Status, and it takes a deep link for the status. See https://www.raycast.com/mommertf/slack. An article on native Slack clients names slack:// deep links as a reason to avoid a browser tab. See https://msga.app/blog/best-slack-desktop-clients/. Code in util.ts and messageLink.ts already handles some links. Check what exists first.

Demand. Medium. The install count shows a large launcher audience for chat.

Effort. Low. Tauri has a deep link plugin.

Needs. Local only.

### 7. Snippets in the composer

Problem. People type the same answers again. Examples are a meeting link, an address or a status reply.

Feature. Let users save named snippets. Typing a semicolon and a name in the composer opens a list. Enter inserts the text. Support the placeholders date, time, clipboard and the name of the other person in a direct space.

Evidence. Superhuman has snippets with variables, a team scope and an inline trigger with the semicolon key. See https://help.superhuman.com/hc/en-us/articles/38450007523475-Snippets for the page title as returned by search. Raycast has snippets with keywords and placeholders for clipboard, date and cursor. See https://www.raycast.com/core-features/snippets.

Demand. Medium. Two popular power tools make it a core feature.

Effort. Low. The composer already has the name suggestion hook and the emoji picker.

Needs. Local only.

### 8. Focus mode

Problem. A user in deep work wants to see only a few spaces and a count that matches them.

Feature. Add a focus mode that limits the room list, the Inbox, the dock badge and the notifications to chosen folders and VIP people. A toggle in the tray and the palette starts and stops it. A preset can start at a set time.

Evidence. Ferdium and Ferdi offer workspaces that show a subset of services and a scheduled Do not disturb. See https://github.com/srwi/ferdi and https://linuxjunkies.org/guides/use-ferdium-or-rambox. Zulip filters recent conversations by folder and by followed topics. See https://zulip.com/help/recent-conversations. Beeper filters by Unread, Drafts, Unanswered and Groups. See https://help.beeper.com/en_US/quick-references/inbox-tips-and-tricks-all-apps-guide. We read the Ferdium pages only through search summaries.

Demand. Medium.

Effort. Low to medium. Folders, saved filters and quiet hours exist. The work is a shared filter that the badge and the notifier respect.

Needs. Local only.

### 9. Archive until new activity

Problem. Do not disturb and mute keep a space but do not clear it. Users want to put a space away and see it again only when someone writes.

Feature. Add Archive to the room menu. An archived space leaves the room list and the Inbox. A new message from someone else brings it back. Add Low priority as a second state. It mutes the space except for mentions and replies and groups it at the bottom. A filter shows the archive.

Evidence. Beeper calls it Archive. A chat hides until its next message. Low Priority removes a chat from the inbox for good. See https://www.beeper.com/changelog/desktop/3.12.10 and https://help.beeper.com/en_US/quick-references/inbox-tips-and-tricks-all-apps-guide. Beeper treats this as the base of Inbox 3.0. The Webex room object has an archive field in rooms.ts. Check whether it only covers the Webex side before work starts.

Demand. High. It is the central triage action in Beeper and Superhuman.

Effort. Medium. The state is local and the rules engine can use it. The room list, the Inbox and the notifier all need a new filter.

Needs. Local only.

### 10. Remind me if no reply

Problem. A user sends a question and forgets to check. Nobody answers and the topic dies.

Feature. Add Remind me if no reply to the message menu and to the composer send menu. rustyex checks the cache at the chosen time. If nobody wrote after the message, it fires the reminder and puts the space in the Inbox. Add an Unanswered filter for the room list. It lists spaces where the last message is from someone else and has no reply from the user.

Evidence. Superhuman reminders default to if no reply and bring the thread back to the top. See the search summary for https://help.superhuman.com/hc/en-us/articles/46005666142733-Remind-Me. Its shortcut Shift+R filters to no reply conversations. Beeper has an Unanswered filter and a Remind Me action. See https://help.beeper.com/en_US/quick-references/inbox-tips-and-tricks-all-apps-guide.

Demand. Medium. It is a known feature of email triage tools.

Effort. Low to medium. Reminders and the cache exist. The check at fire time is a small query.

Needs. Local only.

### 11. Bulk actions in the room list

Problem. After a holiday a user has dozens of spaces to clean up. Each action needs a menu.

Feature. Cmd+click and Shift+click select several spaces. A bar then offers move to folder, mute, mark read, archive and pin.

Evidence. Beeper offers Begin Selecting and Cmd+click, then Archive, Mute, Pin, Low Priority and Remind Me. See https://help.beeper.com/en_US/quick-references/inbox-tips-and-tricks-all-apps-guide.

Demand. Medium.

Effort. Medium. Each action exists for one space. The work is selection state and a bar.

Needs. Local only.

### 12. Actions for macOS Shortcuts

Problem. Some users build their own flows with Shortcuts, Raycast or Alfred. A URL scheme only covers simple cases.

Feature. Expose actions through App Intents. Candidates are Send message to a person, Get unread count, Set Do not disturb and Open space. Each shows in the Shortcuts app and in Spotlight.

Evidence. Apple describes App Intents as the way to expose app actions to Shortcuts and Spotlight. See https://developer.apple.com/documentation/appintents. The page returned only its title, so we rely on general knowledge for the details. Raycast Slack and the Alfred Slack workflow show that users want scriptable chat. See https://www.raycast.com/mommertf/slack and https://github.com/yannickglt/alfred-slack.

Demand. Low to medium.

Effort. High. App Intents need a Swift target or a bridge that Tauri does not give today.

Needs. Local only.

### 13. Spotlight search for messages

Problem. A user types a name or phrase in Spotlight and expects a hit from chat.

Feature. Index spaces, people and optionally message text with Core Spotlight. A hit opens the message in rustyex. The index stays on the Mac. Text indexing is off by default.

Evidence. Apple documents Core Spotlight for third party content. See https://developer.apple.com/documentation/corespotlight. The page returned only its title, so we rely on general knowledge. The user demand is our inference from launcher use.

Demand. Low to medium.

Effort. High. Needs a native bridge. Message text in the system index is a privacy cost that needs a clear opt in.

Needs. Local only.

## Ideas we dropped

- Slack To-dos with due dates. Slack replaced Later with a To-dos tab and a key to save a message. See https://slack.com/help/articles/50668520513939-Accessibility-changelog. rustyex has Saved with reminders, so the gap is small.
- Telegram send without sound. See https://telxplorer.com/en/blog/scheduled-messages-in-telegram-schedule-send-silently-and/. Webex has no flag for it, so rustyex cannot make the other side silent.
- Collapsed reply threads and followed threads from Mattermost. See https://docs.mattermost.com/end-user-guide/collaborate/organize-conversations.html. rustyex has a Threads view and thread panel.
- Element Inbox for all unread messages. The request was closed as not planned in November 2026 and rustyex already has an Inbox. See https://github.com/element-hq/element-meta/issues/1375.
- Zulip topics. Webex has no topic model, so a topic view cannot work.

## Top 10 by value per effort

The list is sorted by value per effort. Ties are ordered by demand.

| Rank | Idea | Value | Effort | Access | Section |
|---|---|---|---|---|---|
| 1 | Jump to the next unread space or mention | High | Low | local only | 1 |
| 2 | Search operators | High | Low | local only | 2 |
| 3 | Mark as unread | High | Low | local only | 4 |
| 4 | VIP people | Medium | Low | local only | 5 |
| 5 | Deep links for launchers | Medium | Low | local only | 6 |
| 6 | Snippets in the composer | Medium | Low | local only | 7 |
| 7 | Keyboard triage in the Inbox | High | Medium | local only | 3 |
| 8 | Archive until new activity and low priority | High | Medium | local only | 9 |
| 9 | Remind me if no reply and an Unanswered filter | Medium | Low to medium | local only | 10 |
| 10 | Focus mode | Medium | Low to medium | local only | 8 |
