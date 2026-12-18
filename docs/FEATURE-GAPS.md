# Feature gaps

This file lists features that rustyex lacks. It compares rustyex with the Webex App, Microsoft Teams, Slack and Zoom. It was written on 2026-12-17. No Webex API was called and no code changed.

## Top 10 recommendations

The list is sorted by value per effort. Value is high, medium or low. Effort is high, medium or low. Ties are ordered by value, then by user demand.

| Rank | Feature | Value | Effort | Access | AI | Row |
|---|---|---|---|---|---|---|
| 1 | Webex meeting summaries and action items in the Recordings tab | High | Low | REST, check | Cisco cloud, no processing by rustyex | G01 |
| 2 | Quiet hours schedule | High | Low | local only | none | G02 |
| 3 | Webex meeting transcripts in the Recordings tab | Medium | Low | REST | none | G03 |
| 4 | Live captions from the local transcript | Medium | Low | local only | local speech model | G04 |
| 5 | Undo send with a short delay | Medium | Low | local only | none | G05 |
| 6 | Copy link to a message | Medium | Low | REST, check | none | G06 |
| 7 | Menu bar item with next meeting and unread count | Medium | Low | local only | none | G07 |
| 8 | Export a space to Markdown or JSON | Medium | Low | local only | none | G08 |
| 9 | Jump to a date in a space | Medium | Low | local only | none | G09 |
| 10 | Global hotkey for quick switch and quick compose | Medium | Low | local only | none | G10 |

Two items just outside the list carry more value than most of the list. Summaries of unread messages by a local model (G11) and a local summary of a local transcript (G12) have high value and medium to high effort. They share one local language model runtime, so plan them together.

## How to read the tables

Access paths use four values.

| Value | Meaning |
|---|---|
| REST | A documented public Webex REST endpoint or webhook covers it. |
| SDK only | It needs the Webex JS SDK, the Mercury websocket or an internal Webex service. |
| local only | rustyex can build it from its own cache or from the operating system. |
| not possible | No usable path exists for a third party client. |

The AI column says where processing happens. "local" means a model that runs on the Mac. "Cisco cloud" means the output comes from Webex AI Assistant and rustyex only reads it.

## Method and limits

1. We read README.md, docs/DESIGN.md, docs/SDK-FEATURES.md, CHANGELOG.md and the file list of src/lib.
2. We read the Webex help pages named in the Source column. Each page was fetched or summarized from a search on 2026-12-17.
3. The pages on developer.webex.com render with JavaScript. The fetch tool returned only page titles. Every REST statement therefore comes from prior knowledge of the API and carries the mark "check". Confirm it in the live reference before work starts.
4. Mercury and the internal conversation service have no public documentation. All "SDK only" rows depend on them.
5. docs/DESIGN.md is partly stale. It lists the GIF picker and the emoji picker as missing, but both exist in src/lib. The rows below only list features that we found no sign of in src/lib.

## What rustyex has today

This is a short summary. The full matrix is in docs/DESIGN.md.

1. Messaging covers spaces, threads, mentions, saved messages, reactions, drafts, scheduled send, reminders, forwarding, adaptive cards, folders, saved filters, an inbox, split view and offline full text search.
2. Meetings cover a week calendar, scheduling, recordings, a join reminder, in-app calls through the optional SDK, backgrounds and a local live transcript.
3. Calling has a dial pad and call history on mock data.
4. Local processing covers the cache, search and transcription with a Parakeet model.

## Gap list

### Messaging

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G05 | Undo send with a short delay | idea for rustyex | local only | none | Medium | Low | The outbox already queues messages. Hold each message for a few seconds before the send. Status: done. New text messages wait in the outbox for 5 seconds. Settings, Messaging sets the delay. 0 turns it off. |
| G06 | Copy link to a message | Webex, Slack, Teams | REST, check | none | Medium | Low | DESIGN.md lists it as MSG-14. The link needs the decoded room and message ids. No Webex help page found for the link format. Status: done with a fallback. Webex documents no link to a single message, so Copy link copies the quoted text and the space link. |
| G09 | Jump to a date in a space | Slack | local only | none | Medium | Low | The SQLite cache holds the history. Offline search already exists. Status: done. The space menu has Jump to date. |
| G13 | Pin messages and a banner message | Webex | SDK only, local fallback | none | Medium | Medium | Webex pins are shared and list by pin date. See https://help.webex.com/en-us/article/p0bsf3/Webex-App-|-Pin-messages-in-a-space. No public REST endpoint found, check. A local pin list is possible but others do not see it. Status: done as local pins. The message menu pins a message and the Pinned tab lists the pins. They stay on this Mac. |
| G14 | Message translation per message and live translation per space | Webex, Teams | local only | local translation model | Medium | Medium | Webex translates per message and per space. See https://help.webex.com/article/38383eb/Webex-App-%7C-Translate-messages-in-a-space. Teams has inline translation. See https://www.ghacks.net/inline-message-translation-microsoft-teams/ Status: done for single messages. Translate in the message menu shows the translation below the message with a local model. The language follows the app or the choice in Settings, Advanced. Live translation per space is not done. |
| G15 | Rewrite a draft with AI | Webex | local only | local language model | Medium | Medium | Webex fixes spelling, style and tone. See https://help.webex.com/en-us/article/7bgx73/Webex-App-%7C-Rewrite-your-messages-with-AI-Assistant. Needs the runtime of G11. Status: done. The Rewrite button in the composer has fix spelling, shorter, more formal and more friendly. The result waits for review and Undo restores the draft. |
| G16 | Typing indicator | Webex, Teams, Slack | SDK only | none | Low | Low | Mercury carries typing activity. The mapper ignores it today. Receiving is cheap. Sending needs the internal conversation service. Status: done for receiving. The line Name is typing shows under the message list for 10 seconds. The mapper reads status.start_typing frames and the frame shape is untested against the real service. rustyex never sends typing events. |
| G17 | Voice and video clips in a message | Webex, Slack | REST for upload, local for capture | none | Medium | Medium | Webex sends voice clips and Vidcast videos. See https://help.webex.com/article/jc7z88/Webex-App-|-Send-a-message and https://help.webex.com/en-us/article/nh3jld0/Webex-App-|-Record-a-Vidcast. Slack clips are at https://slack.com/help/articles/4406235165587-Record-audio-and-video-clips-in-Slack. A plain file upload works through REST. Webex shows it as a file and not as a native clip. Status: done for voice clips. The microphone button in the composer records with MediaRecorder, shows a waveform and the length and attaches the clip as an audio file. Audio attachments play inline. Video clips are not done. |
| G18 | Link previews | Slack, Teams | local only | none | Low | Medium | Needs a fetch of each link, which leaks reads to third party hosts. Keep it opt in. Status: done. Off by default. Settings, Messaging turns it on. Rust loads title, description and image with a timeout and size limits and skips private addresses. |
| G19 | Mention a group, announcement only spaces, moderator delete of other messages | Webex | REST, check | none | Low | Low | These are DESIGN.md rows MSG-06, SPC-09 and MSG-27. Check the Rooms and Messages references first. Status: done, with one open point. @all works as a group mention. Announcement mode shows and changes through isAnnouncementOnly on the Rooms API. A moderator sees Delete as moderator on messages of others. Webex decides if it allows the call, and an error shows when it does not. The Messages API has no documented syntax for named groups, so only @all exists. Untested against the real API. |
| G20 | Name suggestion after a greeting in a direct space | Webex | local only | none | Low | Low | Webex inserts the first name after Hi or Hello. Tab accepts. See https://help.webex.com/article/jc7z88/Webex-App-|-Send-a-message. Status: done. In a direct space, Hi, Hello or Hallo and a space shows a hint with the first name of the other person. Tab adds it. |
| G21 | Local rules for spaces | Slack workflows | local only | none | Medium | Medium | Rules like "move spaces that match a name to a folder" or "mute a space on weekends". See https://slack.com/help/articles/16583775096083-Automations--What-is-a-Slack-workflow. Full Workflow Builder style automation has high effort and low demand in a desktop client. Status: done. Settings, Messaging has a rule list with a name or type condition and the actions folder, mute, mute on weekends and notification level. |
| G22 | Space bookmarks bar | Slack, Webex | local only | none | Low | Low | Webex has shared website shortcuts as space tabs. See https://help.webex.com/article/tdcefv/Webex-App-|-Add-a-website-shortcut-to-a-space. Tabs are internal, so use a local bar. Status: done. A link icon in the space header opens a bar under the header. The links stay on this Mac. You can add, edit, remove and reorder them. |
| G43 | Favorite spaces synced with Webex | Webex | SDK only | none | Medium | Low | Webex stars a space with the conversation tag FAVORITE. Status: done, untested against the real service. A Favorites section sits at the top of the room list. The space menu and the person menu of a direct space have Add to favorites and Remove from favorites. rustyex reads the tags with conversation.list of the SDK and sets them with the verbs favorite and unfavorite. Changes from other clients come through the Mercury socket of the SDK, which rustyex opens, and a list read every 10 minutes. Without the SDK the feature is hidden. |
| G44 | Search all of Webex on the server | Webex | SDK only | none | Medium | Medium | The internal search plugin of the SDK sends an encrypted query to the search service. Status: done, untested against the real service. After a local search, Search all of Webex asks the server and adds the messages that the local results lack. They carry a Webex tag. The step runs on a click. The step is off while a filter is active, because the server does not apply it. An old result outside the cache may be too far back for a jump. The first search binds a new KMS search key to the account. Results from spaces outside the room list are skipped. Without the SDK the step is hidden. |

### AI features

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G11 | Summary of unread messages, a time range and a thread | Webex, Slack, Teams, Zoom | local only | local language model | High | High | Webex offers 1 hour, 1 day, 1 week and unread. See https://help.webex.com/en-us/article/mmrwtp/Webex-App-%7C-Generate-space-summaries and https://help.webex.com/article/nqvghfx/Webex-App-|-Summarize-your-message-threads. The Cisco service has no public API, so rustyex must summarize the cached text itself. The high effort includes a model runtime and a model download. Slack is at https://slack.com/blog/news/slack-ai-has-arrived. Status: done for unread messages. The Summarize unread button in the space header and in the Inbox summarizes the cached messages with a local Qwen3 4B model. The model downloads on demand from Settings, Advanced. Status update: time ranges for the last hour, day and week and thread summaries are done. The Summarize menu in the space header has them and the thread panel has a Summarize thread button. Status: done. |
| G12 | Summary and action items from a local transcript | Webex, Teams, Zoom | local only | local language model | High | Medium | Webex produces notes, action items and chapters. See https://help.webex.com/en-us/article/nslyqzx/Webex-App-%7C-AI-generated-meeting-summaries-and-transcripts-in-recordings. Reuses the runtime of G11. Zoom is at https://news.zoom.com/ai-companion-3-0-and-zoom-workplace/. Status: done. The Summarize button on a saved transcript writes a summary, decisions and action items with owners. The Markdown file is saved next to the transcript. |
| G23 | Suggest a meeting from a conversation | Webex, Zoom | local only | local language model | Low | Medium | Webex added chat based scheduling in April 2026. See https://help.webex.com/en-us/article/8dmbcr/What's-New-in-Webex-Suite. Status: done. A chat that mentions a meeting with a day or a time shows Schedule a meeting above the composer. The local model reads the newest messages and fills title, day, time, length and people. The code turns the day word into a date. The user confirms in the meeting form. |
| G24 | Ask a question across all cached messages | Webex, Slack, Teams | local only | local language model | Medium | High | Webex calls it unified conversational search. See https://help.webex.com/en-us/article/8dmbcr/What's-New-in-Webex-Suite. Needs retrieval over the FTS index and the runtime of G11. Status: done. The search panel has an Ask tab. It runs keyword extraction and the FTS index, picks the best messages within a budget and asks the local model for an answer with numbered citations. Quality of the 4B model is limited. It sometimes cites a neighbor message. |

### Meetings

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G01 | Webex made summaries, notes and action items for past meetings | Webex | REST, check | Cisco cloud | High | Low | The host gets summaries after a cloud recording. See https://help.webex.com/en-us/article/nslyqzx/Webex-App-%7C-AI-generated-meeting-summaries-and-transcripts-in-recordings. Confirm the endpoint and scope in https://developer.webex.com/docs/api/v1/meetings. Status: done. The Recordings tab and the meeting action Transcript and summary show the Webex summary and action items. Needs the optional scope meeting:summaries_read. The path /meetingSummaries is untested against the real API. |
| G03 | Webex made transcripts for past meetings | Webex | REST | none | Medium | Low | The Meeting Transcripts API lists and downloads transcripts. See https://developer.webex.com/docs/api/v1/meeting-transcripts. Needs a new scope. The README scope list has none for it. Status: done. The Recordings tab lists Webex transcripts and opens the text. Needs the optional scope meeting:transcripts_read. |
| G04 | Live captions over a call | Webex, Teams, Zoom | local only | local speech model | Medium | Low | The local transcript already exists. Show the last lines as an overlay. Webex captions have style options. See https://help.webex.com/en-us/article/8dmbcr/What's-New-in-Webex-Suite. Translated captions need a paid Webex add on. See https://help.webex.com/en-us/article/nqzpeei. Status: done. The Captions button shows the last two transcript lines over the call video. |
| G25 | Calendar meetings from the Mac calendar | Webex | local only | none | Medium | Medium | Webex merges Google and Microsoft 365 calendars into the meetings list. See https://help.webex.com/en-us/article/nkb6gsk/Webex-App-|-View-upcoming-meetings. rustyex can read EventKit and detect join links. It asks for a system permission. Status: done. The Meetings view has a Mac calendar section. It asks for permission first, reads EventKit through objc2, finds Webex, Zoom, Teams and Google Meet links and shows a Join button. A denied permission shows a hint with a button for System Settings. Needs a manual test on a Mac with a calendar. |
| G26 | In meeting chat, raise hand and reactions | Webex, Teams, Zoom | SDK only | none | Medium | Medium | Webex has reactions, gestures and raise hand. See https://help.webex.com/article/bxg7wz/Webex-App-|-Use-reactions-in-your-meetings. Check which calls the bundled SDK exposes. Status: done for raise hand and reactions. The call controls have a Hand button and a Reactions menu. The participant list shows raised hands first. They call Members.raiseOrLowerHand and Meeting.sendReaction of the Webex JS SDK. Untested against a real meeting. In meeting chat is not done. |
| G27 | Huddle style audio drop in from a space | Slack | REST for the link, SDK only in app | none | Medium | Medium | Slack huddles start as audio only from a channel. See https://slack.com/features/huddles. rustyex has a Meet button. A one click audio join with the camera off is the gap. Status: done. The headphones button in the space header joins with audio only and the camera off. Without the SDK it opens the space in the Webex app. |
| G28 | Polls, Q and A and breakouts | Webex, Teams, Zoom | not possible | none | Low | High | Webex runs polls and Q and A through Slido. Slido does not work in breakouts. See https://help.webex.com/en-US/article/o8hygt/Known-issues-and-limitations-for-polls-and-Q&A-in-Slido. DESIGN.md puts Slido out of scope. |
| G29 | Hand gesture reactions | Webex | local only | local vision model | Low | High | Webex recognizes seven gestures on desktop. See https://help.webex.com/article/bxg7wz/Webex-App-|-Use-reactions-in-your-meetings. |
| G30 | Search inside transcripts | idea for rustyex | local only | none | Medium | Low | Check if the transcript list already feeds the FTS index. Status: done. Search lists matching transcript lines and opens the transcript at the line. A scan of the saved files does this, not the FTS index. |

### Calling

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G31 | Call forwarding settings | Webex | REST, check | none | Medium | Medium | Webex forwards to voicemail, another line or a number. See https://help.webex.com/en-us/article/n6ycytf/Webex-App-|-Forward-your-phone-calls. Scopes may need admin rights, check. Needs a Webex Calling license. |
| G32 | Voicemail list and playback | Webex | REST, check | none | Medium | Medium | See https://help.webex.com/en-us/article/8u5983/Webex-App-|-Listen-to-or-read-your-voice-messages. Transcription is a server feature and works on the primary line only. See https://help.webex.com/en-us/article/nkt0zpab/Voicemail-transcription-for-Webex-Calling. |
| G33 | Hold, transfer, park and pickup | Webex | REST, check | none | Medium | Medium | See https://help.webex.com/en-us/article/s23ts9/Webex-Park-and-Retrieve-Calls. The telephony calls API covers call control, check. |

### Personal productivity and look

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G02 | Quiet hours schedule | Webex | local only | none | High | Low | Webex mutes notifications and calls on chosen days and times. See https://help.webex.com/article/ng7w8cj. rustyex has Do Not Disturb. A schedule adds a timer and a day grid. Webex cannot sync it, because the setting has no public API. Status: done. Settings, Notifications has days and a time range. |
| G07 | Menu bar item with next meeting and unread count | idea for rustyex | local only | none | Medium | Low | Tauri has a tray API. The data exists in the meetings and unread state. Status: done. The menu has Open, Join, New message, Quiet hours and Quit. |
| G08 | Export a space to Markdown or JSON | idea for rustyex | local only | none | Medium | Low | The cache has the history. Files stay as links. Status: done. The space menu exports Markdown or JSON from the cache. |
| G10 | Global hotkey for quick switch and quick compose | Slack, Teams | local only | none | Medium | Low | The command palette exists. Add a system wide shortcut that opens it. Status: done. The default is Cmd+Shift+Space and Settings, General changes it. |
| G34 | Inline reply from a notification | Slack, Teams, Webex | local only | none | Medium | Medium | macOS supports reply actions on notifications. Needs the Tauri notification plugin or a small native layer. Status: done, untested on a real notification. The Tauri notification plugin has no actions on macOS, so a small objc2 bridge posts the notification with UNUserNotificationCenter and a Reply text action. It works inside an app bundle only. Whether an unsigned or not notarized bundle gets notification permission needs a manual test. Linux shows a Reply button through the actions of the notification plugin. It opens the message, because Linux notifications have no text field. Untested on a Linux desktop. Windows uses the same Reply button as a toast action. Untested on Windows. |
| G35 | Share extension for files and text | Webex | local only | none | Medium | Medium | DESIGN.md row MOB-01. Needs a native macOS target. |
| G36 | Several accounts | Slack, Teams | REST | none | Medium | High | DESIGN.md row ACT-03. Touches the keychain, the cache and Mercury. |
| G37 | Contacts list and contact groups | Webex | SDK only, local groups possible | none | Low | Medium | Webex has groups called Top contacts and Other contacts. See https://help.webex.com/en-us/article/z3397j/Webex-App-|-Add-someone-to-your-Contacts-list. Status: done. The new People view has a Contacts section with local groups and live presence. Contacts and groups stay in local storage on this Mac, because the public API has no contacts list. |
| G38 | Custom status text and scheduled out of office | Teams | not possible | none | Low | not applicable | Teams has both. See https://support.microsoft.com/en-us/teams/notifications-settings/schedule-an-out-of-office-status-in-microsoft-teams. Webex takes out of office from the calendar. See https://help.webex.com/article/ng7w8cj. The public People API only reads status. Status: done, local only. The public People API has no field for a status text and none for an out of office time, so both stay in rustyex. The People view sets them. The avatar shows the plane during the schedule. An automatic reply in direct spaces is off until the user turns it on. |
| G42 | MCP server for AI agents | idea for rustyex | REST | none | High | Medium | AI agents plan meetings and read spaces through the Model Context Protocol. Status: done. Settings, Integrations has the switch, the token, the tool modes and the activity log. Write tools ask for approval. The live behavior with a real account and a real agent is untested. See docs/MCP.md. |
| R07 | Keyboard triage in the inbox with J, K, E, H and R | Superhuman | local only | none | High | Medium | Research rank 7. Status: done. In the Inbox, J and K move the selection, E marks the space as done, H opens Remind me, R opens a quick reply and Enter opens the space. A footer shows the keys. Done means mark the space as read, because Webex keeps read markers per space. |
| R08 | Archive a space until new activity, and a low priority state | Superhuman, Slack | local only | none | High | Medium | Research rank 8. Status: done. The space menu has Archive until new activity and Low priority. An archived space leaves the list, the badge and the inbox, and comes back with its next message. The Archived filter lists them. A low priority space sits in a Low priority section at the bottom and shows no badge. Both stay on this computer. The macOS dock badge is counted by the core and still includes these spaces. |
| R10 | Composer snippets with date and clipboard placeholders | Slack, Teams | local only | none | Medium | Low | Research rank 10. Status: done. A semicolon in the composer searches the snippets. Placeholders are {date}, {time}, {clipboard} and {name}. Settings, Messaging manages them. |
| R11 | Remind me if nobody replies, and an Unanswered filter | Superhuman | local only | none | Medium | Medium | Research rank 11. Status: done. The Remind me menu on a sent message has If nobody replies with presets. rustyex checks the cached messages when the time comes and notifies only when nobody replied. The Inbox has an Unanswered tab with your messages that hold a question mark and got no reply in 14 days. The desktop notification goes through the notification plugin and is untested on a bundle. |
| R03 | VIP people who get through quiet hours and have their own filter | Superhuman, Beeper | local only | none | Medium | Low | Research rank 3. Status: done. The person menu and the profile card mark a person as VIP. A VIP message passes Do not disturb and quiet hours when Settings, Notifications allows it. A VIP chip in the room list shows direct spaces with VIPs. It never passes a muted space. |
| R06 | Time sensitive and grouped notifications with avatars | Apple Mail, Slack | local only | none | High | Low | Research rank 6. Status: done with a fallback. Notifications group per space through the thread id. The sender avatar is the notification image. A mention or a VIP message asks for the time sensitive level. An unsigned app has no Time Sensitive Notifications entitlement, so the system shows the normal level. A round avatar needs Communication Notifications and an extra entitlement, so it is not done. Untested on a real notification. |
| R09 | Notification sound per space | Webex add ons | local only | none | Medium | Low | Research rank 9. Status: done on macOS. The space menu has Notification sound next to Notifications. It lists the macOS system sounds and four built in tones. rustyex plays the sound itself and posts the notification without one, because the system sound list is limited to the app bundle. Linux and Windows keep the system sound. |
| R12 | Focus mode that limits the list, badge and notifications | Ferdium, Zulip | local only | none | Medium | Medium | Research rank 12. Status: done. Settings, Notifications picks folders and whether VIPs stay. The room list, the rail count, the dock badge, the menu bar count and notifications show only those. The tray, the palette and Cmd+Shift+M toggle it. An optional end time turns it off. |

### Content and collaboration

| ID | Feature | Seen in | Access | AI | Value | Effort | Notes and source |
|---|---|---|---|---|---|---|---|
| G39 | Whiteboards in spaces | Webex, Zoom | not possible | none | Medium | High | See https://help.webex.com/en-us/article/ne9qdcz/Webex-App-|-Create-and-annotate-a-whiteboard-in-a-space. No public API found for whiteboard content. Link to the Webex app instead. |
| G40 | Space tabs and apps | Webex | SDK only | none | Low | Medium | See https://help.webex.com/en-us/article/n3thdub/Webex-App-%7C-Add-an-app-to-a-space. Tabs use internal services. |
| G41 | Loop style live components | Teams | not possible | none | Low | High | Both sides need the same component host. See https://support.microsoft.com/en-us/teams/apps-service/send-a-loop-component-in-microsoft-teams-chats. |

## Notes on the Webex only gaps

1. Reactions, flags and read state already use the SDK bridge. Pins, typing and tabs would use the same bridge and carry the same legal risk. See docs/SDK-FEATURES.md.
2. Rows G01 and G03 need new OAuth scopes. Users must update their integration and log in again. Add a hint in the login setup.
3. Rows G31 to G33 need a Webex Calling license. Hide them for users without one.
4. The Webex December release adds an unread filter. rustyex already has the Inbox and saved filters, so no gap remains. See https://help.webex.com/en-us/article/8dmbcr/What's-New-in-Webex-Suite.

## Notes on local AI

1. One runtime serves G11, G12, G14, G15, G23 and G24. Pick it once. Candidates are llama.cpp bindings or MLX. License and model size need a review first.
2. Messages are decrypted on the Mac, so a local model never sends text to a third party. This is a selling point against Slack AI, Teams Copilot, Zoom AI Companion and Webex AI Assistant.
3. Use the consent and download prompts of the transcription feature as the model for the first run.
