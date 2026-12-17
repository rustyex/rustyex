# Webex App pain points and feature ideas

Research date 2026-12-17. This file lists what Webex App users complain about and ask for. It then proposes features that rustyex does not have yet.

## Method and limits

- I used web search and public pages. I read README.md, CHANGELOG.md and docs/FEATURE-GAPS.md first and dropped every idea that rustyex has or that FEATURE-GAPS.md lists.
- Reddit gave no results. Search returned no reddit.com pages and the fetch tool cannot open old.reddit.com. This file has no Reddit findings.
- Cisco Community pages and the G2 Webex App page return HTTP 403 to the fetch tool. I used the search result summaries of these pages. I could not open the full threads.
- The Webex ideas portal pages at ciscocollabcustomer.ideas.aha.io returned 404 to the fetch tool. Vote counts below come from search snippets and may be out of date.
- Hacker News has few useful hits. The comments are from 2009 to 2023 and are about Webex Meetings and Linux support. They do not describe the messaging app.
- I found no star breakdown for the Mac App Store listing. The US listing shows 4.6 from 9.8K ratings.
- Many threads date from 2020 to 2022 and describe the older Webex Teams app. I mark old evidence as old.
- The demand labels are my reading of how many independent sources I found. They are not vote counts.
  - Common means four or more independent sources.
  - Occasional means two or three.
  - Rare means one.
- I never called the Webex API and never read the keychain.

## What rustyex already covers

These requests came up in the research. rustyex has them, so I propose nothing new.

- Export of a space. Webex has no built in export of a full space. People use scripts, see https://community.cisco.com/t5/webex-meetings-and-webex-app/export-chat-history/m-p/4388813 and https://github.com/skaffff/webex-tools. rustyex has export to Markdown and JSON.
- Unread messages first. An idea asks for spaces with unread messages at the top, see https://community.cisco.com/t5/webex-meetings-and-webex-app/show-unread-messages-on-top-on-webex-former-webex-teams/td-p/4430132. rustyex has the Inbox and saved filters.
- Quiet hours, reminders, scheduled send, drafts, folders and a command palette. All exist.
- Unified search across all spaces. A mobile idea says search is global only, see https://ciscocollabcustomer.ideas.aha.io/ideas/WXCUST-I-11726. rustyex has a local full text index.

## Complaints by theme

### Speed and resource use

- Users report lag when they type or switch spaces, slow meeting joins and high CPU or memory use. Most threads are old.
  - Webex Teams lag when switching spaces. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-teams-app-is-very-slow-freezes-momentarily-when-using/m-p/4969079
  - Slow join and slow screen share, 2022. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-too-slow/td-p/4637241
  - High CPU on Mac. https://community.cisco.com/t5/webex-meetings-and-webex-app/high-cpu-usage-with-webex-teams-on-mac/td-p/3917862
  - Memory growth in an old Teams build, Cisco bug CSCvt64370. https://community.cisco.com/t5/webex-administration/cisco-web-teams-for-os-x-v3-0-15164-0-memory-usage-grows-from/td-p/4060393
  - Apple silicon user at about 100 percent of one core. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-experiance-on-mac-os-apple-m1/m-p/4937955
- G2 reviewers of Webex Suite say the desktop app feels heavy and slow to open. https://www.g2.com/products/cisco-webex-suite/reviews
- The usual workaround is Help, Health Checker, reset the local database. One admin thread says a user needs 5 to 15 resets to get a working state. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-app-audio-crash/m-p/5206638
- A third party project claims a native Mac client starts 3.8 times faster. I could not verify it. https://github.com/schneidermayer/webex-fast
- rustyex position. Speed is the main selling point. A visible startup and memory benchmark would answer this theme. That is a marketing task and needs no feature.

### Stability, login and updates

- Users get logged out of messaging several times a day. https://www.capterra.com/p/237272/Webex/reviews/
- A Cisco Community thread has a user who signs in every day. Idle timeouts and token expiry are likely causes. https://community.cisco.com/t5/webex-meetings-and-webex-app/automatically-logged-off-every-day/td-p/4607220
- Update regressions break notification sounds and audio. Affected Mac builds were 41.4.0.18516 and 41.4.0.18629, see https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-notification-sounds-not-working/td-p/4395659. A Trustpilot reviewer says Webex was fine until the latest update. https://jp.trustpilot.com/review/webex.com
- The Webex Meetings app relaunches itself every few hours even with startup options off. This thread is old and about Meetings. https://community.cisco.com/t5/webex-administration/cisco-webex-meetings-keeps-opening-itself-every-couple-hours/m-p/4079153

### Notifications

- Desktop alerts and sounds stop working without a settings change. https://community.cisco.com/t5/collaboration-applications/webex-desktop-notifications-not-working/td-p/4780658
- Phantom unread counts stay after the messages are gone. The workaround is a right click on each space. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-shows-non-existent-unread-messages/td-p/4540801
- Users cannot get a reaction notification. A Cisco answer says an idea WXCUST-I-6241 exists. https://community.cisco.com/t5/webex-meetings-and-webex-app/notifications-for-emoji-reactions-on-sent-messages/td-p/5545277
- Sounds exist per space type only. Paid Mac add ons like Chirpy and TrillMark sell per notification sounds, which shows demand. https://help.webex.com/en-us/article/nizi9w8/Webex-App-|-Set-notifications-for-specific-spaces and https://chirpy.pro/guides/webex
- Idea portal requests ask for a numeric unread count per space and for no unread marks in muted spaces. WXCUST-I-5056 had 5 votes and the status Not likely to implement. WXCUST-I-5115 had 2 votes. https://ciscocollabcustomer.ideas.aha.io/ideas/WXCUST-I-5056
- Another idea asks to move the pop up or turn it off. https://ciscocollabcustomer.ideas.aha.io/ideas?category=6974899127822459411

### Search

- A Capterra reviewer calls messaging clunkier than Slack and says it is cumbersome to find old messages or files in busy spaces. https://www.capterra.com/p/237272/Webex/reviews/
- Search shows nothing after a few hours of use until the user restarts the app. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-app-search-fails-intermittently/td-p/4514805
- The filters are In, From and With only. The help article lists no date filter and no file type filter. https://help.webex.com/en-us/article/iecbvc/Webex-App-|-Find-people,-spaces,-messages,-files,-and-devices
- A user asks to filter a space search by my reactions. https://community.cisco.com/t5/webex-meetings-and-webex-app/messaging-quot-space-quot-searches-filter-by-quot-my-reactions/m-p/4457538
- Mobile search is global only and has no search in one space. The idea has 33 votes and the status Not likely to implement. https://ciscocollabcustomer.ideas.aha.io/ideas/WXCUST-I-11726

### Spaces, unread state and layout

- Spaces sort by activity only. A thread says there is no alphabetical option, and it is about 1,770 days old. https://community.cisco.com/t5/webex-meetings-and-webex-app/alphabetize-or-organize-spaces-and-dms/td-p/4406876
- Sections exist, up to 50, but a thread asks how to order them. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-teams-sections-feature-how-can-i-order-the-sections/m-p/4843803
- Idea portal requests include sort messages by time with oldest first and a longer status duration than 7 days. The status idea had 12 votes. https://ciscocollabcustomer.ideas.aha.io/ideas?category=6974899127822459411
- A unified activity feed idea had 3 votes and the status Need more info. https://ciscocollabcustomer.ideas.aha.io/?category=6818613218476354207&sort=trending
- A Capterra reviewer says spaces and teams are glitchy and the interface is cluttered when switching between messaging, meetings and calling. https://www.capterra.com/p/237272/Webex/reviews/
- G2 reviewers say settings are scattered across the app and the learning curve is steep. https://www.g2.com/products/cisco-webex-suite/reviews

### Meetings and calls

- Mac screen share permission loops and black previews. https://community.cisco.com/t5/webex-meetings-and-webex-app/ppt-sharing-problem/m-p/4301963
- Meeting links open in the browser instead of the app. The causes are a saved browser choice and a site mismatch. https://community.cisco.com/t5/webex-meetings-and-webex-app/webex-meetinglink-does-not-open-in-app/td-p/4666251
- Users want a different browser for Webex App chat links. https://community.cisco.com/t5/webex-meetings-and-webex-app/use-a-different-browser-for-webex-app-chat-links/td-p/4520309
- Chat is hard to find while sharing a screen. https://www.capterra.com/p/237272/Webex/reviews/
- A user asks for an immediate away status and a timer shorter than 5 minutes. https://community.cisco.com/t5/webex-meetings-and-webex-app/change-availability-webex-teams/td-p/4092894
- First time guests struggle to join without the desktop app, a G2 theme. https://www.g2.com/products/cisco-webex-suite/reviews

### File handling

- Excel and text files have no preview in Webex. https://help.webex.com/en-US/article/bsmvpdb/Webex-App-|-Known-issues
- Admin policy can block download, preview or upload. The upload limit is 2 GB. https://help.webex.com/article/ncbzpu/Webex-App-Unable-to-share-or-download-files and https://kb.wisc.edu/vs/88407
- Screenshots do not paste in some cases. The fix advice is to save as PNG and try another client. I found this only in search summaries.
- rustyex already has a viewer for PDFs, images and text files. A viewer for spreadsheets and Markdown is a small step.

### Formatting and writing

- The Webex Markdown subset is small. Headings stop at three levels and not all styles combine. https://help.webex.com/en-us/article/nbf0ydx/Webex-App-|-Format-Messages
- Pasted text takes on the app styles and some formatting is lost. Same source.
- The Messages API limit is 7439 bytes. https://developer.webex.com/docs/api/v1/messages/create-a-message

## Feature ideas

### 1. Search operators and a filter bar

- User problem. Finding an old message or file in a busy space is slow. Webex has In, From and With. It has no date, file type, link or reaction filter.
- Feature. Add from, in, before, after, has file, has link, mentions me and reacted by me to the rustyex search, with chips and autocomplete. Reuse the local SQLite index.
- Demand. Common. Sources are the Capterra review, the search failure thread, the help article and the reactions filter thread above.
- Effort. Low to medium.
- Needs. Local code only. Reactions in the cache may need a small schema change.

### 2. One click repair for local data

- User problem. When the app misbehaves, Webex tells users to reset the local database through the Health Checker. Some need many resets. Phantom unread counts and a blank search box have the same cure.
- Feature. A Settings, Advanced panel with sync status, cache size, Rebuild search index, Recount unread and Reset local cache. A banner offers it when the unread count differs from the cached messages.
- Demand. Common. Sources are the audio crash thread, the phantom unread thread and the search failure thread.
- Effort. Low.
- Needs. Local code only.

### 3. Link router for Webex links

- User problem. Meeting and space links open in the wrong place, in the browser or in the Webex app, and users cannot choose.
- Feature. Register rustyex for webex links. Offer a choice per link type. Space links open the space in rustyex. Meeting links join in the Webex app, in the SDK call if installed, or in the browser. Remember the choice.
- Demand. Occasional. Sources are the two Cisco Community threads above.
- Effort. Medium.
- Needs. Local code only. A custom URL scheme or a universal link needs a check on macOS.

### 4. Per space notification sounds and a sound picker

- User problem. All messages sound the same. Webex sets sounds by space type only. Users pay for add ons to get more.
- Feature. Choose a sound per space, per folder, for mentions and for direct messages. Import a local sound file. A volume setting per rule.
- Demand. Occasional. Sources are the Webex help article and the Chirpy and TrillMark pages.
- Effort. Low to medium. The sound must play from the app, because the macOS notification sound list is limited to the bundle.
- Needs. Local code only. This pairs well with the local rules for spaces.

### 5. Sort and layout options for the room list

- User problem. Spaces sort by activity only and users want alphabetical, unread first or manual order.
- Feature. A sort menu in the room list with activity, name, unread first and manual drag. Sort by folder. Remember the choice per saved filter.
- Demand. Occasional. Sources are the alphabetize thread, the sections order thread and the unread first idea.
- Effort. Low.
- Needs. Local code only.

### 6. Unread count per space, with muted spaces quiet

- User problem. Spaces show a bold name but no number. Muted spaces still show unread marks.
- Feature. Show a count on each row. Make muted spaces show a small dot only, with an option to hide it. Check first if rustyex has this, because the README names only the dock badge and the Inbox.
- Demand. Occasional. Sources are the ideas WXCUST-I-5056, WXCUST-I-5115 and WXCUST-I-5030.
- Effort. Low.
- Needs. Local code only.

### 7. Reaction notifications

- User problem. Nobody learns that someone reacted to their message.
- Feature. An opt in notification, "Anna reacted with a thumbs up to your message". Add a level per space. Batch several reactions in one alert.
- Demand. Occasional. A Cisco answer links the open idea WXCUST-I-6241. Some users like the quiet reaction, so it must be opt in.
- Effort. Medium.
- Needs. Webex SDK or Mercury. A Cisco Community reply says the REST API has no reactions. rustyex already receives reactions through the SDK bridge, so check if Mercury carries the event.
- Source. https://community.cisco.com/t5/webex-meetings-and-webex-app/notifications-for-emoji-reactions-on-sent-messages/td-p/5545277

### 8. Follow a thread

- User problem. In a space set to mentions only, replies to a thread you started or joined do not alert you. I inferred this from the notification options. I found no report that confirms it.
- Feature. A Follow thread switch. rustyex alerts on new replies in followed threads and follows threads you wrote in by default.
- Demand. Rare. Treat as unproven.
- Effort. Medium.
- Needs. Local code only, if Mercury delivers thread replies in muted spaces. Check this.
- Source. https://help.webex.com/en-us/article/nmoypobb/Webex-App-|-Set-notifications-for-all-spaces

### 9. Search inside settings

- User problem. Settings sit in several places and new users cannot find them.
- Feature. Add settings entries to the command palette and a search field in the Settings dialog.
- Demand. Occasional. Source is the G2 review page.
- Effort. Low.
- Needs. Local code only.

### 10. Chat panel that stays visible during a screen share

- User problem. Chat is hard to find while sharing.
- Feature. A small floating chat window for the call space that stays on top and shows new messages. It uses the existing split view code.
- Demand. Rare.
- Effort. Medium.
- Needs. Webex SDK for in app calls. For calls in the Webex app it is local code only.
- Source. https://www.capterra.com/p/237272/Webex/reviews/

### 11. Snippets with a slash trigger

- User problem. People retype the same answers. Webex has no canned replies in the messaging app. The Engage product has them.
- Feature. Local snippets with a short name. Type a slash and the name to insert one. Fill fields such as name and date.
- Demand. Rare. I found no Webex source that asks for it. The idea rests on Slack and Missive habits.
- Effort. Low.
- Needs. Local code only.
- Source. https://missiveapp.com/blog/canned-responses

### 12. Launch at login and start hidden

- User problem. Webex starts on its own, or does not start when wanted.
- Feature. Settings for Launch at login and Start in the menu bar only. Quit really quits.
- Demand. Rare. The thread is about Meetings and old.
- Effort. Low.
- Needs. Local code only.
- Source. https://community.cisco.com/t5/webex-administration/cisco-webex-meetings-keeps-opening-itself-every-couple-hours/m-p/4079153

### 13. Longer status and presence overrides

- User problem. Webex limits the status duration to 7 days. A timer for away is too slow.
- Feature. Choose a custom duration for Do not disturb and Away. rustyex keeps the timer and resets the Webex status when it ends.
- Demand. Rare to occasional. The idea had 12 votes.
- Effort. Medium.
- Needs. Webex REST API for presence. Check which presence writes the public API allows, because the CHANGELOG says the People API only reads.
- Source. https://ciscocollabcustomer.ideas.aha.io/ideas?category=6974899127822459411

### 14. Catch up card after quiet hours

- User problem. After a night or a focus block, users face a long list of spaces.
- Feature. When quiet hours end, show a card with the count of mentions and direct messages and a local summary of the busiest spaces. One click opens the Inbox.
- Demand. Rare. This follows from the unread complaints and not from a direct request.
- Effort. Medium.
- Needs. Local model and local code.

### 15. Session health notice

- User problem. Silent logouts. Users find out when a message fails.
- Feature. Refresh the token in the background and show a clear banner before it expires. Keep the draft and outbox when a login is needed. Show why the session ended.
- Demand. Occasional. Sources are the Capterra review and the daily logout thread.
- Effort. Low to medium. Check what rustyex does today, because the docs say nothing about token refresh.
- Needs. Webex REST API, OAuth refresh.
- Source. https://community.cisco.com/t5/webex-meetings-and-webex-app/automatically-logged-off-every-day/td-p/4607220

### 16. Previews for spreadsheets and Markdown

- User problem. Webex cannot preview Excel and text files.
- Feature. Add CSV, XLSX and Markdown rendering to the file viewer.
- Demand. Rare. One help page lists the gap.
- Effort. Medium. XLSX needs a parser.
- Needs. Local code only.
- Source. https://help.webex.com/en-US/article/bsmvpdb/Webex-App-|-Known-issues

## Top 10 by value per effort

1. Search operators and a filter bar. Common demand, low to medium effort, local only.
2. One click repair for local data. Common demand, low effort, local only.
3. Sort and layout options for the room list. Occasional demand, low effort, local only.
4. Unread count per space with quiet muted spaces. Occasional demand, low effort, local only. Verify first that it is missing.
5. Per space notification sounds. Occasional demand, low to medium effort, local only.
6. Search inside settings. Occasional demand, low effort, local only.
7. Session health notice. Occasional demand, low to medium effort, REST API.
8. Link router for Webex links. Occasional demand, medium effort, local only.
9. Reaction notifications. Occasional demand, medium effort, SDK or Mercury.
10. Launch at login and start hidden. Rare demand, low effort, local only.

Snippets, longer status overrides, follow a thread, the catch up card, the floating chat and file previews follow below the top 10.
