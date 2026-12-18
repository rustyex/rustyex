# rustyex design

This document describes what rustyex builds and in which order. The team implements from it. It was written on 2026-12-17 against the code in this repository.

## Terms

- A space is any Webex conversation. A group space has many people. A direct space has two people. The REST API and the code call a space a room.
- The bridge is a module in the webview that loads the Webex JS SDK and calls internal Webex services for rustyex. It exists in part for calls today.
- The engine is the Rust sync code in crates/rustyex-core.
- An access path says how rustyex reaches a feature. The six values are public REST API, Mercury event, JS SDK, internal or encrypted API only, not possible, and local only.
- A state says what rustyex has today. The values are done, partial and missing.
- Unconfirmed marks a claim that no source in this document proves.

## Goals and non-goals

### Goals

1. A Webex user can do daily messaging, meetings and calls in rustyex without the Webex app.
2. rustyex is faster than the Webex app. A space opens in under 100 ms from the cache. Search returns in under 200 ms.
3. rustyex adds features that Webex lacks, such as local full history search, folders, split view, scheduled send and a read later list.
4. The layout is dense and keyboard first. Every action has a menu entry and a shortcut or a palette command.
5. The token never leaves the machine except to Webex hosts.

### Non-goals

1. rustyex does not replace Control Hub. Admin APIs stay out of scope.
2. rustyex does not implement the Webex end to end encryption protocol in Rust in the first year. The bridge uses the JS SDK for encrypted features.
3. rustyex does not support Webex devices such as Boards and Desk Pro with proximity pairing.
4. rustyex does not host webinars or run Slido.
5. rustyex does not offer a mobile app.

## Architecture and data flow

### Components

- `crates/webex-api` holds the REST client and the Mercury websocket. It knows Webex and nothing about storage. client.rs sends the bearer token and checks that file and paging URLs stay on the API origin. mercury.rs registers a device at WDM, opens the socket, acks frames and maps activities to `WebexEvent` with ids only.
- `crates/rustyex-core` holds the SQLite store with FTS5, the sync engine, settings in TOML and the keychain access.
- `src-tauri` exposes Tauri commands and forwards `CoreEvent`s to the window as the event `core-event`.
- `src` is the Svelte 5 UI. `src/lib/api.ts` wraps every command. `src/lib/mock.ts` replaces it in a plain browser for demo mode.
- `src/lib/calls` loads the Webex JS SDK meetings entry from `webex/meetings` in its own chunk. Source https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/meetings.js

### Data flow

1. Login stores the token in the OS keychain through `keyring`.
2. The engine runs `initial_sync`. It reads me, teams and rooms, then the newest page of messages for the 30 most active spaces, then the people of direct spaces.
3. The engine opens Mercury. Each event triggers a REST fetch by id, an upsert in SQLite and a `CoreEvent`.
4. The UI reads views from SQLite through commands. It never calls Webex directly, except through the bridge.
5. A reconnect runs `incremental_sync` for spaces whose `lastActivity` is newer than the cache.

### Planned bridge

Encrypted features need the Webex KMS. The bridge reaches them through the full `webex` SDK entry. That entry loads `plugin-memberships`, `plugin-messages`, `internal-plugin-presence`, `internal-plugin-dss` and `plugin-encryption`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/webex.js

- The bridge runs in the main webview next to the call code. It is a TypeScript module `src/lib/bridge` with one interface and two implementations, real and mock.
- It sends results to Rust with commands such as `store_reactions`. Rust stays the only writer of SQLite.
- It is off when the setting "Extended Webex features" is off.

Two costs come with the bridge.

1. The SDK registers its own WDM device and opens its own Mercury socket. With the Rust socket, rustyex has two devices per run. Task T4.2 researches one shared connection. The shared device approach is unconfirmed.
2. The full SDK is large and uses internal services that Cisco can change without notice. The license of the `webex` package is the Cisco General Terms, as noted in sdk.ts.

A Rust port of the KMS protocol is the alternative. It needs JOSE, ECDH key exchange with the KMS over Mercury and per space key caching. It costs several weeks and has no public spec. This document does not plan it.

### Trust boundaries for the token

1. The keychain holds the token at rest. The env var `RUSTYEX_TOKEN` overrides it for development.
2. The Rust process holds the token in `WebexClient`. It sends it only to `https://webexapis.com` and to WDM and Mercury hosts. `check_same_origin` guards file and paging URLs.
3. The webview receives the token through the `access_token` command for the SDK. Today `csp` is null in tauri.conf.json. Any script injection in the webview can read the token. The security section sets a CSP.
4. The Webex SDK in the webview persists its credentials with `@persist`. Its browser config stores bounded data in localStorage. The token then likely reaches WKWebView storage on disk. This comes from SDK source and was not observed. ACT-04 limits the adapter to the device entry.
5. Logs never contain the token. errors.ts scrubs bearer strings. The Rust side must not log request headers.

## Feature matrix

The matrix has 134 entries. 82 are done, 16 are partial and 36 are missing. 41 are P0, 49 are P1 and 44 are P2.

P0 means the next release needs it. P1 means a daily user misses it. P2 means it can wait.

Some features exist and are switched off. The entry names the flag.

- `calling` rail view in src/lib/views/index.ts. See CAL-03, CAL-04 and CAL-07.
- `team` rail view in src/lib/views/index.ts. See SPC-11.
- `recordings` room tab in src/lib/views/index.ts. See MTG-14.
- `availability` and `prejoin` dialogs in src/lib/views/index.ts. See PPL-04 and MTG-10.
- `rustyex.multistream` in browser storage. See MTG-11.

### Messaging

- MSG-01 Send a message with text and Markdown
  - Access path is public REST API.
  - `POST /messages` with `markdown`. The text limit is 7439 bytes.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- MSG-02 Edit my message
  - Access path is public REST API.
  - `PUT /messages/{messageId}`.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- MSG-03 Delete my message
  - Access path is public REST API.
  - `DELETE /messages/{messageId}`.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- MSG-04 Reply in a thread
  - Access path is public REST API.
  - `POST /messages` with `parentId`. `GET /messages?parentId=` lists replies.
  - Source https://developer.webex.com/docs/api/v1/messages and https://help.webex.com/en-us/article/nvrq4ycb
  - State is done. Priority is P0.
- MSG-05 Mention a person or everybody
  - Access path is public REST API.
  - Markdown `<@personId>` and `<@all>`. `mentionedPeople` comes back on read.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
  - @all works as a group mention.
- MSG-06 Mention a group
  - Access path is public REST API.
  - The message object has `mentionedGroups`. The send syntax is not documented on the reference page.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is missing. Priority is P2.
  - Only @all works. Named groups are missing.
  - This entry is unconfirmed.
- MSG-07 Quote a message
  - Access path is public REST API.
  - rustyex inserts a Markdown quote and sends it with `POST /messages`. Webex shows a quote card. The card format is internal.
  - Source https://developer.webex.com/docs/api/v1/messages and https://help.webex.com/en-us/article/nuayvai
  - State is done. Priority is P1.
  - The Quote action in the message menu and the Q key insert the text.
  - This entry is unconfirmed.
- MSG-08 Emoji reactions
  - Access paths are internal or encrypted API only and Mercury event.
  - `conversation.addReaction` and `deleteReaction` in the internal conversation plugin. Reactions are encrypted activities. The public API has no reaction endpoint.
  - Source https://help.webex.com/en-us/article/ipw68q and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js and https://community.cisco.com/t5/webex-for-developers/add-message-reactions-like-thumbs-up-through-webex-api/m-p/4823126
  - State is done. Priority is P1.
  - Reactions show as pills. The quick bar sends the seven Webex reactions. Needs the `bridge` setting. The SDK paths are unconfirmed against a real account.
  - Spec S09.
- MSG-09 Typing indicator
  - Access paths are internal or encrypted API only and Mercury event.
  - `conversation.updateTypingStatus` sends it. Mercury delivers it. The Mercury event name is not read from source yet.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js
  - State is missing. Priority is P2.
  - The Mercury typing event is dropped. The composer sends none.
  - This entry is unconfirmed.
- MSG-10 Read receipts per person
  - Access paths are JS SDK and Mercury event.
  - `memberships.listWithReadStatus` in the public SDK plugin. It calls the internal conversation service. Acknowledge activities arrive on Mercury.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-memberships/src/memberships.js and https://help.webex.com/en-us/article/niosssk
  - State is done. Priority is P1.
  - The SeenBy addon lists readers. Needs the `bridge` setting. The SDK paths are unconfirmed against a real account.
  - Spec S09.
- MSG-11 Unread state synced with other Webex clients
  - Access path is JS SDK.
  - `memberships.updateLastSeen` sends an acknowledge activity. `listWithReadStatus` reads my last seen message. The public REST API has no read state.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-memberships/src/memberships.js and https://developer.webex.com/docs/api/v1/memberships
  - State is done. Priority is P0.
  - The read bridge fetches and pushes the marker. Needs the `bridge` setting. The SDK paths are unconfirmed against a real account.
  - Spec S01.
- MSG-12 Live edits by other people
  - Access paths are Mercury event and public REST API.
  - Mercury sends an activity for an edit. rustyex then fetches `GET /messages/{messageId}`. The exact verb and parent type for edits are not verified.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-mercury and https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
  - The core handles the Mercury update event and emits MessageUpdated.
  - This entry is unconfirmed.
  - Spec S02.
- MSG-13 Forward a message
  - Access path is public REST API.
  - Download the file with the token, then `POST /messages` to the target space with text and file.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - ForwardDialog calls `forward_message`.
  - Spec S12.
- MSG-14 Copy a link to a message
  - Access path is not possible.
  - Webex message deep links are not documented for third party clients.
  - Source https://help.webex.com/en-us/article/nuayvai
  - State is missing. Priority is P2.
  - Only the space link exists. A message link is missing.
  - This entry is unconfirmed.
- MSG-15 Flag a message
  - Access path is internal or encrypted API only.
  - `flag.create`, `flag.list` and `flag.delete` in the internal flag plugin. The plugin is on npm as `@webex/internal-plugin-flag`. Webex allows 200 flags.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-flag/src/flag.js and https://help.webex.com/en-us/article/9hf3oc
  - State is done. Priority is P1.
  - The flag button syncs through the bridge. The remote flag path is unconfirmed.
  - This entry is unconfirmed.
  - Spec S10.
- MSG-16 Message reminders
  - Access paths are internal or encrypted API only and local only.
  - Webex reminders allow up to 28 days. No public API exists. rustyex can run reminders locally.
  - Source https://help.webex.com/en-us/article/1j3p8o
  - State is done. Priority is P1.
  - Reminders stay local. The core fires them and the Saved view lists them.
  - This entry is unconfirmed.
  - Spec S10.
- MSG-17 Schedule a message to send later
  - Access path is local only.
  - rustyex stores the message and sends it with `POST /messages` at the due time. The app must run at that time.
  - Source https://help.webex.com/en-us/article/1j3p8o and https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - The Send later menu of the composer queues a scheduled outbox entry.
  - This entry is unconfirmed.
  - Spec S11.
- MSG-18 Drafts that survive a restart
  - Access path is local only.
  - rustyex stores drafts in SQLite.
  - State is done. Priority is P1.
  - Drafts persist through `save_draft` and the drafts store.
  - Spec S11.
- MSG-19 Formatting toolbar and shortcuts
  - Access path is local only.
  - The toolbar writes Markdown. Webex supports bold with Command+B.
  - Source https://help.webex.com/en-us/article/7wr87q
  - State is done. Priority is P1.
  - The toolbar has bold, italic, code, code block, link, quote and list. Cmd+B and Cmd+I work.
  - Spec S11.
- MSG-20 Adaptive cards from bots
  - Access path is public REST API.
  - Read `attachments` with content type `application/vnd.microsoft.card.adaptive`. Render with the Adaptive Cards renderer.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - The Cards addon renders adaptive cards.
  - Spec S13.
- MSG-21 Submit adaptive card actions
  - Access path is public REST API.
  - `POST /attachment/actions` with `messageId` and `inputs`.
  - Source https://developer.webex.com/docs/api/v1/attachment-actions
  - State is done. Priority is P1.
  - `submit_card` sends the action.
  - Spec S13.
- MSG-22 GIF picker
  - Access path is public REST API.
  - Send a GIF as a file with `POST /messages`. A GIF search provider needs its own key.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is missing. Priority is P2.
  - The picker offers emoji only. A GIF source and its terms are open.
- MSG-23 Voice clips
  - Access path is public REST API.
  - The message object has `isVoiceClip`. Sending a voice clip through REST is not documented.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- MSG-24 New messages line and jump to first unread
  - Access path is local only.
  - rustyex knows the read marker per space.
  - Source https://help.webex.com/en-us/article/gkxwfe
  - State is done. Priority is P1.
  - The New line and the jump pill work. Shift+Escape marks the space read.
  - Spec S01.
- MSG-25 Group messages by author across day lines
  - Access path is local only.
  - Pure UI rule in MessageList.svelte.
  - State is done. Priority is P0.
- MSG-26 Link previews
  - Access paths are internal or encrypted API only and local only.
  - Webex creates previews on the server and encrypts them. rustyex can fetch Open Graph data locally when the user turns it on.
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- MSG-27 Moderator deletes a message of another person
  - Access path is public REST API.
  - `DELETE /messages/{messageId}` works for moderators of a locked space.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- MSG-28 Mentions view
  - Access path is public REST API.
  - `GET /messages?mentionedPeople=me` per space. rustyex reads mentions from its cache.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- MSG-29 Threads view across spaces
  - Access path is public REST API.
  - rustyex builds it from cached replies.
  - Source https://help.webex.com/en-us/article/nvrq4ycb
  - State is done. Priority is P0.
- MSG-30 Emoji picker with topic tabs
  - Access path is local only.
  - A tab per topic such as smileys, people, food and symbols, with a search field.
  - State is missing. Priority is P2.
  - The picker shows one fixed list of 39 emoji.

### Spaces and teams

- SPC-01 Space list sorted by activity
  - Access path is public REST API.
  - `GET /rooms?sortBy=lastactivity` with paging.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P0.
- SPC-02 Create a group space with people
  - Access path is public REST API.
  - `POST /rooms`, then `POST /memberships` per person.
  - Source https://developer.webex.com/docs/api/v1/rooms and https://developer.webex.com/docs/api/v1/memberships
  - State is done. Priority is P0.
- SPC-03 Edit name and description
  - Access path is public REST API.
  - `PUT /rooms/{roomId}` with `title` and `description`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P0.
- SPC-04 Delete a space
  - Access path is public REST API.
  - `DELETE /rooms/{roomId}`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P1.
- SPC-05 Leave a space
  - Access path is public REST API.
  - `DELETE /memberships/{membershipId}` with my membership.
  - Source https://developer.webex.com/docs/api/v1/memberships
  - State is done. Priority is P0.
- SPC-06 Add and remove people
  - Access path is public REST API.
  - `POST /memberships` and `DELETE /memberships/{membershipId}`.
  - Source https://developer.webex.com/docs/api/v1/memberships
  - State is done. Priority is P0.
- SPC-07 Make a person a moderator
  - Access path is public REST API.
  - `PUT /memberships/{membershipId}` with `isModerator`.
  - Source https://developer.webex.com/docs/api/v1/memberships
  - State is done. Priority is P1.
  - `set_moderator` sets the role. The person menu shows it.
  - Spec S03.
- SPC-08 Lock a space
  - Access path is public REST API.
  - `PUT /rooms/{roomId}` with `isLocked`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P1.
  - `set_locked` sends `isLocked` with the title.
  - Spec S03.
- SPC-09 Announcement mode
  - Access path is public REST API.
  - `PUT /rooms/{roomId}` with `isAnnouncementOnly`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is missing. Priority is P2.
- SPC-10 Find and join public spaces of my org
  - Access path is public REST API.
  - `GET /rooms?orgPublicSpaces=true`. The space has `isPublic` and `madePublic`. Joining with `POST /memberships` for myself is not verified.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- SPC-11 Teams and team spaces
  - Access path is public REST API.
  - `GET /teams`, `GET /rooms?teamId=`, `GET /team/memberships`.
  - Source https://developer.webex.com/docs/api/v1/teams and https://developer.webex.com/docs/api/v1/team-memberships
  - State is partial. Priority is P1.
  - The sidebar groups spaces by team. The team page is a stub and `teams.rs` is empty.
  - The rail view `team` has `enabled: false` in src/lib/views/index.ts. TeamPage.svelte is a stub.
  - Spec S14.
- SPC-12 Create a team and manage team members
  - Access path is public REST API.
  - `POST /teams`, `PUT /teams/{teamId}`, `POST /team/memberships`.
  - Source https://developer.webex.com/docs/api/v1/teams and https://developer.webex.com/docs/api/v1/team-memberships
  - State is missing. Priority is P2.
- SPC-13 Space ID and space link
  - Access path is public REST API.
  - The space id comes from `GET /rooms`. The Webex link format is `webexteams://im?space=<uuid>`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P0.
  - This entry is unconfirmed.
- SPC-14 Space meeting details with link, SIP address and number
  - Access path is public REST API.
  - `GET /rooms/{roomId}/meetingInfo`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is done. Priority is P0.
- SPC-15 Hide a direct space
  - Access path is public REST API.
  - `PUT /memberships/{membershipId}` with `isRoomHidden`. The field applies to direct spaces.
  - Source https://developer.webex.com/docs/api/v1/memberships and https://help.webex.com/en-us/article/nz44xmg
  - State is done. Priority is P1.
  - `hide_direct` sets `isRoomHidden`.
  - Spec S03.
- SPC-16 Favorites synced with Webex
  - Access paths are internal or encrypted API only and Mercury event.
  - Mercury carries favorite and unfavorite verbs. The write call is an internal conversation tag.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js and https://help.webex.com/en-us/article/uaayuo
  - State is partial. Priority is P1.
  - Pins stay local. Webex favorites do not sync.
  - This entry is unconfirmed.
  - Spec S15.
- SPC-17 Custom sections synced with Webex
  - Access path is internal or encrypted API only.
  - Webex allows 50 sections with 500 spaces each. No public API exists.
  - Source https://help.webex.com/en-us/article/uaayuo
  - State is partial. Priority is P1.
  - Folders stay local. No known API syncs Webex sections.
  - This entry is unconfirmed.
  - Spec S15.
- SPC-18 Notification level per space synced with Webex
  - Access path is internal or encrypted API only.
  - `conversation.muteMessages`, `muteMentions` and the unmute calls set tags on the conversation.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js and https://help.webex.com/en-us/article/nmoypobb
  - State is partial. Priority is P1.
  - The level pushes through the SDK. Without the conversation lookup it stays local.
  - Spec S15.
- SPC-19 Space avatar
  - Access path is internal or encrypted API only.
  - `conversation.assign` uploads an encrypted avatar. Reading it needs the KMS key of the space.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js
  - State is done, untested against the real service. Priority is P2.
  - `conversation.get` returns the avatar file. The SDK decrypts it and `conversation.download` loads it. The small image is cached in <app data>/avatars/.
  - The internal team object has `generalConversationUuid`. The SDK marks the General space with it. The title rule is the fallback.
- SPC-20 Space tabs
  - Access path is public REST API.
  - `GET /room/tabs?roomId=`, `POST /room/tabs`.
  - Source https://developer.webex.com/docs/api/v1/room-tabs
  - State is missing. Priority is P2.
- SPC-21 Linked OneDrive or SharePoint folder
  - Access path is public REST API.
  - `GET /room/linkedFolders?roomId=`.
  - Source https://developer.webex.com/docs/api/v1/ecm-folder-linking
  - State is missing. Priority is P2.
- SPC-22 Space classification label
  - Access path is public REST API.
  - `classificationId` on the space and `GET /classifications`.
  - Source https://developer.webex.com/docs/api/v1/rooms
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- SPC-23 Mark a space as read or unread
  - Access paths are local only and JS SDK.
  - rustyex moves its local marker. MSG-11 adds the Webex sync.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-memberships/src/memberships.js
  - State is done. Priority is P0.
- SPC-24 Space menu and person menu actions
  - Access paths are public REST API and local only.
  - The menus behind the three dots call existing commands.
  - Source https://help.webex.com/en-us/article/4eawbp
  - State is done. Priority is P0.
  - The menus have hide, notification level, moderator actions and copy space link for direct spaces.
  - Spec S03.
- SPC-25 Guest and external person badge
  - Access path is public REST API.
  - `personOrgId` on memberships differs from my `orgId`.
  - Source https://developer.webex.com/docs/api/v1/memberships
  - State is missing. Priority is P2.
- SPC-26 Merged Chats section for direct chats and spaces
  - Access path is local only.
  - One list sorted by the last activity.
  - State is done. Priority is P1.
  - The filter chips split it by type.
- SPC-27 Draft chat with a person who has no space
  - Access path is local only and public REST API.
  - The first message creates the direct space.
  - State is done. Priority is P0.
  - DraftChat opens from search and the person menu.

### Files and content

- FIL-01 Send a file
  - Access path is public REST API.
  - `POST /messages` as multipart with one file.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
  - This entry is unconfirmed.
- FIL-02 Send many files at once
  - Access path is public REST API.
  - One `POST /messages` per file. The first message carries the text.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - The attach button takes many files and the composer lists them as chips.
  - Spec S11.
- FIL-03 Inline image preview
  - Access path is public REST API.
  - GET on the file URL with the token.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- FIL-04 Download a file
  - Access path is public REST API.
  - GET on the file URL with the token.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P0.
- FIL-05 Files tab with all files of a space
  - Access path is public REST API.
  - `GET /messages?roomId=` pages back. rustyex lists files from its cache.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is partial. Priority is P1.
  - The tab lists files from the cache and the backfill. Older files are missing.
  - Spec S16.
- FIL-06 Wait while Webex scans a file
  - Access path is public REST API.
  - A file URL can answer HTTP 423 with `Retry-After`.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - The client retries after 423 and the UI shows a scanning badge.
  - This entry is unconfirmed.
  - Spec S16.
- FIL-07 Document thumbnails and previews
  - Access paths are internal or encrypted API only and local only.
  - Webex thumbnails are encrypted. rustyex can preview downloaded files with the OS.
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- FIL-08 Whiteboards in a space
  - Access path is internal or encrypted API only.
  - The internal board plugin reads and writes encrypted boards.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-board and https://help.webex.com/en-us/article/ne9qdcz
  - State is missing. Priority is P2.

### Meetings

- MTG-01 List upcoming meetings
  - Access path is public REST API.
  - `GET /meetings` with `from` and `to`.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is done. Priority is P0.
- MTG-02 Join a meeting in rustyex
  - Access path is JS SDK.
  - `webex.meetings.create` and `joinWithMedia` in the meetings plugin.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is partial. Priority is P0.
  - Join works and the SDK keeps its device across starts. One mixed remote video shows. Media failures need clear fallbacks.
  - Spec S04.
- MTG-03 Open a meeting in the browser
  - Access path is public REST API.
  - `webLink` of the meeting or `meetingLink` of the space.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is done. Priority is P0.
- MTG-04 Personal room details and start
  - Access paths are public REST API and JS SDK.
  - `GET /meetingPreferences/personalMeetingRoom`, then join its SIP address.
  - Source https://developer.webex.com/docs/api/v1/meeting-preferences
  - State is done. Priority is P0.
- MTG-05 Schedule a meeting
  - Access path is public REST API.
  - `POST /meetings`.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is done. Priority is P1.
  - MeetingForm creates a meeting with invitees and repeats.
  - Spec S17.
- MTG-06 Edit or cancel a meeting
  - Access path is public REST API.
  - `PUT /meetings/{meetingId}`, `DELETE /meetings/{meetingId}`.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is done. Priority is P1.
  - The calendar menu edits and cancels, with a scope for repeating meetings.
  - Spec S17.
- MTG-07 Meeting invitees
  - Access path is public REST API.
  - `GET /meetingInvitees?meetingId=`, `POST /meetingInvitees`.
  - Source https://developer.webex.com/docs/api/v1/meeting-invitees
  - State is done. Priority is P2.
  - MeetingForm takes people and email addresses.
- MTG-08 Lobby and admit people
  - Access paths are JS SDK and public REST API.
  - The meetings plugin admits members. `POST /meetingParticipants/admit` also exists.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings and https://developer.webex.com/docs/api/v1/meeting-participants
  - State is done. Priority is P1.
  - The host sees the lobby and admits one person or all.
  - Spec S18.
- MTG-09 Mute, camera and screen share
  - Access path is JS SDK.
  - `mediaHelpers` streams and `publishStreams`.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/media-helpers
  - State is done. Priority is P0.
- MTG-10 Choose microphone, camera and speaker
  - Access path is JS SDK.
  - `navigator.mediaDevices.enumerateDevices` and the `deviceId` constraint of `createMicrophoneStream` and `createCameraStream`.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/media-helpers
  - State is done. Priority is P0.
  - The settings tab, the pre-join view and the call menu choose devices. rustyex sets the macOS default for the speaker and the microphone.
  - The `prejoin` dialog has `enabled: false` in src/lib/views/index.ts. It is a stub. The real pre-join view is src/lib/calls/PreJoin.svelte and it is on.
  - Spec S04.
- MTG-11 Gallery with one video per person
  - Access path is JS SDK.
  - Multistream in the meetings plugin. The option names are not verified.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is partial. Priority is P1.
  - The gallery works with one mixed video. One video per person is off by default.
  - Switched off by the browser storage key `rustyex.multistream`. Set it to 1 to turn it on.
  - This entry is unconfirmed.
  - Spec S18.
- MTG-12 Chat inside a meeting
  - Access path is internal or encrypted API only.
  - The conversation plugin handles in-meeting chat events.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- MTG-13 Raise hand and meeting reactions
  - Access path is JS SDK.
  - The meetings plugin has members and reactions APIs. Names are not verified.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- MTG-14 Recordings list and playback
  - Access path is public REST API.
  - `GET /recordings`, `GET /recordings/{recordingId}` gives download links.
  - Source https://developer.webex.com/docs/api/v1/recordings
  - State is done. Priority is P1.
  - The Meetings view lists recordings, plays them and downloads them.
  - The room tab `recordings` has `enabled: false` in src/lib/views/index.ts. It is a stub and the Meetings view hosts the real list.
  - Spec S19.
- MTG-15 Transcripts and meeting summaries
  - Access path is public REST API.
  - `GET /meetingTranscripts`, `GET /meetingSummaries?meetingId=`.
  - Source https://developer.webex.com/docs/api/v1/meeting-transcripts and https://developer.webex.com/docs/api/v1/meeting-summaries
  - State is missing. Priority is P2.
  - Local transcription is in progress. See MTG-23.
  - This entry is unconfirmed.
- MTG-16 Live captions
  - Access path is JS SDK.
  - The voicea plugin is part of the meetings bundle.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-voicea and https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/meetings.js
  - State is missing. Priority is P2.
  - Local transcription can feed captions later. See MTG-23.
- MTG-17 Background blur and noise removal
  - Access path is JS SDK.
  - Effects in media helpers. The browser noise suppression is on now.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/media-helpers
  - State is done. Priority is P2.
  - The picker offers blur and built-in images.
  - This entry is unconfirmed.
- MTG-18 Breakouts, polls, Q and A and Slido
  - Access paths are internal or encrypted API only and public REST API.
  - REST reads poll and Q and A results after the meeting. Live use needs internal services.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is missing. Priority is P2.
- MTG-19 Meet button in a space
  - Access paths are JS SDK and public REST API.
  - `GET /rooms/{roomId}/meetingInfo`, then join the SIP address.
  - Source https://developer.webex.com/docs/api/v1/rooms and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is done. Priority is P0.
- MTG-20 Join reminder before a meeting starts
  - Access paths are public REST API and local only.
  - rustyex polls `GET /meetings` and notifies one minute before the start.
  - Source https://developer.webex.com/docs/api/v1/meetings
  - State is done. Priority is P1.
  - The core finds due meetings and notify.rs shows a join toast.
  - Spec S17.
- MTG-21 Virtual background images
  - Access path is local only.
  - Built-in images and one custom image, drawn with a segmentation mask.
  - State is done. Priority is P2.
  - The choice lives in the settings key `videoBackground`.
- MTG-22 Share preview in a call
  - Access path is local only.
  - A small preview of the screen that I share.
  - State is done. Priority is P2.
- MTG-23 Local meeting transcription
  - Access path is local only.
  - The crate `rustyex-transcribe` runs Parakeet on the CPU. Audio and text stay on this computer.
  - State is partial. Priority is P1.
  - The engine and the segmenter exist. The modules model, session and markdown are not written. No Tauri command or UI uses the crate.
- MTG-24 Record and transcribe a meeting only on a button press, with a consent box
  - Access path is local only.
  - The user presses a button and ticks a box that says they have consent to record. The transcript saves on this computer and one click shares it in the space.
  - State is missing. Priority is P1.
  - Needs MTG-23 and a way to capture the call audio.
- MTG-25 Set the default audio device of the Mac
  - Access path is local only.
  - CoreAudio calls from `audio.rs`.
  - State is done. Priority is P1.
  - The WKWebView offers only the system devices. Windows and Linux need other code.

### Calling

- CAL-01 Direct audio or video call to a Webex user
  - Access path is JS SDK.
  - `webex.meetings.create(email)` dials the person.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is done. Priority is P0.
- CAL-02 Incoming call ring, accept and decline
  - Access path is JS SDK.
  - `meeting:added` with type `INCOMING`.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is done. Priority is P0.
- CAL-03 Phone calls with Webex Calling and a dial pad
  - Access path is JS SDK.
  - The calling package has `CallingClient`. It needs a Webex Calling license.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is partial. Priority is P1.
  - The view and the dial pad work with the demo backend. `createSdkBackend` in sdk.ts returns null.
  - The rail view `calling` has `enabled: false` in src/lib/views/index.ts. startCalling turns it on only when a backend starts. None starts yet.
  - This entry is unconfirmed.
  - Spec S20.
- CAL-04 Call history
  - Access path is JS SDK.
  - `CallHistory` in the calling package.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is partial. Priority is P1.
  - The history list works with the demo backend. No real backend exists.
  - The rail view `calling` has `enabled: false`. See CAL-03.
  - Spec S20.
- CAL-05 Voicemail
  - Access path is JS SDK.
  - `Voicemail` in the calling package.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is missing. Priority is P2.
- CAL-06 Call settings such as forwarding and do not disturb
  - Access path is JS SDK.
  - `CallSettings` in the calling package.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is missing. Priority is P2.
- CAL-07 Hold, transfer and merge
  - Access path is JS SDK.
  - Call controls in `CallingClient`.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is partial. Priority is P2.
  - Hold and mute exist in the UI and the demo backend. Transfer and merge are missing.
  - The rail view `calling` has `enabled: false`. See CAL-03.
  - This entry is unconfirmed.

### Contacts and presence

- PPL-01 Find colleagues in the directory
  - Access paths are public REST API and JS SDK.
  - `GET /people?displayName=` matches names that start with the query. `GET /people?email=` finds exact emails in my org. The DSS plugin has full search.
  - Source https://developer.webex.com/docs/api/v1/people and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-dss/src/dss.ts
  - State is done. Priority is P0.
  - The search sends up to three queries, merges them with the cache and ranks exact matches first.
  - Spec S05.
- PPL-02 Profile card
  - Access path is public REST API.
  - `GET /people/{personId}`.
  - Source https://developer.webex.com/docs/api/v1/people
  - State is done. Priority is P0.
- PPL-03 See presence of other people live
  - Access paths are public REST API and internal or encrypted API only.
  - `status` on `GET /people` for my org. Live updates need the internal presence plugin.
  - Source https://developer.webex.com/docs/api/v1/people and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-presence/src/presence.js
  - State is done. Priority is P1.
  - The SDK presence subscription updates live. A 60 second poll fills the gaps.
  - Spec S21.
- PPL-04 Set my availability
  - Access path is internal or encrypted API only.
  - `presence.setStatus` posts to the apheleia service. Webex offers Busy and Do not disturb with a duration.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-presence/src/presence.js and https://help.webex.com/en-us/article/njzs6wl
  - State is done. Priority is P1.
  - The availability menu in the nav rail sets the status with a duration.
  - The dialog `availability` has `enabled: false` in src/lib/views/index.ts. It is a stub. The real menu is src/lib/AvailabilityMenu.svelte and it is on.
  - Spec S21.
- PPL-05 Custom status message
  - Access path is internal or encrypted API only.
  - No public API. The internal call is not found yet.
  - Source https://help.webex.com/en-us/article/njzs6wl
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- PPL-06 Contacts list and contact groups
  - Access path is JS SDK.
  - `Contacts` in the calling package.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
  - State is missing. Priority is P2.
  - This entry is unconfirmed.
- PPL-07 Personal room of another person
  - Access path is public REST API.
  - The profile card shows the personal room link from the SIP address.
  - State is done. Priority is P1.

### Notifications

- NOT-01 Desktop notification for a new message
  - Access path is local only.
  - The Tauri notification plugin.
  - Source https://help.webex.com/en-us/article/nmoypobb
  - State is done. Priority is P0.
- NOT-02 Unread badge on the app icon
  - Access path is local only.
  - `set_badge_count` on the window.
  - State is done. Priority is P0.
- NOT-03 Notification click opens the space
  - Access path is local only.
  - The notification plugin action handler.
  - State is done. Priority is P1.
  - A click on the notification opens the message.
  - Spec S22.
- NOT-04 Sounds per space type
  - Access path is local only.
  - rustyex plays its own sounds.
  - Source https://help.webex.com/en-us/article/nizi9w8
  - State is missing. Priority is P2.
- NOT-05 Quiet hours
  - Access path is local only.
  - rustyex suppresses notifications by schedule.
  - State is missing. Priority is P2.
  - Do not disturb suppresses notifications. A schedule is missing.
- NOT-06 Missed call notification
  - Access path is JS SDK.
  - A meeting removed without a join.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings
  - State is partial. Priority is P2.
  - A toast shows for a missed call. No system notification shows.

### Search

- SRC-01 Search messages
  - Access paths are local only and internal or encrypted API only.
  - rustyex searches its SQLite FTS index. Server search needs the internal search plugin and a KMS search key.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-search/src/search.js
  - State is partial. Priority is P0.
  - Search covers cached and backfilled messages only. Server search is missing.
  - Spec S06.
- SRC-02 Search filters for person, space, date and files
  - Access path is local only.
  - FTS query plus SQL filters.
  - State is done. Priority is P1.
  - The panel has chips and the tokens from, in, before, after and has.
  - Spec S06.
- SRC-03 Search files by name
  - Access paths are local only and public REST API.
  - File names come from HEAD on each file URL.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - `search_files` matches file names.
  - Spec S06.

### Accessibility

- ACC-01 Keyboard navigation and shortcuts
  - Access path is local only.
  - Webex has Tab navigation and Alt or Command with arrows between spaces.
  - Source https://help.webex.com/en-us/article/7wr87q
  - State is partial. Priority is P0.
  - Shortcuts cover palette, search, views, spaces, messages and zoom. Back and forward and custom chords are missing.
  - Spec S07.
- ACC-02 Screen reader support
  - Access path is local only.
  - ARIA roles and live regions.
  - Source https://help.webex.com/en-us/article/gkxwfe
  - State is partial. Priority is P1.
  - Lists and live regions have roles. No audit with a screen reader exists.
  - Spec S07.
- ACC-03 Text size and zoom
  - Access path is local only.
  - Webview zoom and the font size token.
  - State is done. Priority is P1.
  - The Appearance tab sets the text size. Cmd+Plus, Cmd+Minus and Cmd+0 zoom.
  - Spec S07.
- ACC-04 High contrast theme
  - Access path is local only.
  - A token set.
  - State is missing. Priority is P2.
- ACC-05 Reduced motion
  - Access path is local only.
  - `prefers-reduced-motion` in theme.css.
  - State is done. Priority is P1.
  - theme.css turns animation off for reduced motion.

### Account

- ACT-01 Log in with a personal access token
  - Access path is public REST API.
  - The token works for 12 hours.
  - Source https://developer.webex.com/docs/getting-your-personal-access-token
  - State is done. Priority is P0.
- ACT-02 Log in with OAuth and refresh the token
  - Access path is public REST API.
  - `/v1/authorize` with PKCE and `/v1/access_token` with a refresh token.
  - Source https://developer.webex.com/docs/integrations and https://developer.webex.com/docs/login-with-webex
  - State is partial. Priority is P0.
  - PKCE login, the local callback and the refresh task work. The client id has no settings field and needs an edit of settings.toml.
  - Spec S08.
- ACT-03 Several accounts
  - Access path is local only.
  - One store and keychain entry per account.
  - State is missing. Priority is P2.
- ACT-04 Keep the token out of webview storage
  - Access path is local only.
  - The SDK credentials plugin persists its state with `@persist` into the bounded storage. The browser config of the `webex` package sets a localStorage adapter as `boundedAdapter` by default. The token then likely sits in WKWebView storage on disk, outside the keychain. This comes from SDK source and was not observed in the running app.
  - Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/webex-core/src/lib/credentials/credentials.js and https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/webex-core/src/lib/storage/decorators.js and https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/config-storage.shim.js
  - State is done. Priority is P0.
  - sdk.ts keeps only the device entry in webview storage.
  - Spec S08.

### Integrations and bots

- INT-01 Messages from bots
  - Access path is public REST API.
  - Bots post normal messages and cards.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - Bot messages and cards show.
  - Spec S13.
- INT-02 Manage my webhooks
  - Access path is public REST API.
  - `GET /webhooks`, `POST /webhooks`.
  - Source https://developer.webex.com/docs/api/v1/webhooks
  - State is missing. Priority is P2.
- INT-03 Embedded apps in spaces and meetings
  - Access path is not possible.
  - The embedded apps framework runs in Cisco clients only.
  - State is missing. Priority is P2.
  - This entry is unconfirmed.

### Admin related

- ADM-01 Respect retention and deletions
  - Access paths are public REST API and Mercury event.
  - Deleted messages vanish from REST. rustyex must delete them from the cache.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - Live deletes work. A daily reconcile removes messages that retention deleted.
  - Spec S02.
- ADM-02 Org policy that disables read receipts
  - Access path is internal or encrypted API only.
  - The admin can turn read receipts off for the org.
  - Source https://help.webex.com/en-us/article/niosssk
  - State is missing. Priority is P2.
  - This entry is unconfirmed.

### Mobile features

- MOB-01 Share to a space from other apps
  - Access paths are local only and public REST API.
  - The macOS share menu and a drop target.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is missing. Priority is P2.
  - A file drop on a space exists. The share menu is missing.
- MOB-02 Read offline
  - Access path is local only.
  - The SQLite cache.
  - State is done. Priority is P1.
  - Cached spaces open offline and an offline banner shows.
  - Spec S02.
- MOB-03 Send queue while offline
  - Access paths are local only and public REST API.
  - rustyex stores outgoing messages and sends them on reconnect.
  - Source https://developer.webex.com/docs/api/v1/messages
  - State is done. Priority is P1.
  - The outbox queues messages and sends them on reconnect.
  - Spec S11.

### Interface and settings

- SET-01 Settings dialog with tabs
  - Access path is local only.
  - General, Appearance, Notifications, Audio and video, Meetings, Messaging and Advanced.
  - State is done. Priority is P1.
- SET-02 Time format of 12 hours, 24 hours or the system
  - Access path is local only.
  - The setting `timeFormat`.
  - State is done. Priority is P2.
- SET-03 Color themes
  - Access path is local only.
  - Copper, soft, midnight and catppuccin, with light, dark and system modes.
  - State is done. Priority is P2.
- SET-04 Sliding pill on tab groups
  - Access path is local only.
  - The `slidePill` action moves one indicator under the active tab.
  - State is done. Priority is P2.


## Features that Webex lacks

Each item has a reason. All of them are local only unless the text says otherwise.

1. Local full history search with filters. Webex search needs the server and is slow for old spaces. See S06.
2. Folders for spaces. They exist. Webex sections are limited to the Webex clients and do not cover nested groups.
3. Split view. Two spaces side by side in the main area. It helps when one person copies data between two teams.
4. Scheduled send. It avoids late night pings across time zones. See S11.
5. Reminders that also work for my own notes. See S10.
6. Saved replies. Text snippets that a slash command inserts, such as `/standup`. It saves time on repeated answers.
7. Read later. A queue separate from flags. Flags mean action, read later means reading.
8. Custom keyboard shortcuts. Power users map actions to their own chords.
9. Plugins. A small API for local scripts that add palette commands and message actions. It lets the community add features without forks. A first version can run sandboxed JS in a hidden webview.
10. Offline send queue. Messages written on a train go out on reconnect. See S11.
11. Unified inbox. One list with mentions, thread replies, reactions to my messages and reminders. It replaces four places in Webex.
12. Snooze a space. The space leaves the unread list until a set time. It helps with busy spaces that need a look once a day.
13. Keyword alerts. A notification when a message contains a chosen word, even in muted spaces. On call engineers need this.
14. Export a space to Markdown. It helps with notes and handovers.
15. Pop out a space into its own window. It helps with two screens.
16. Catch up view. A space shows its unread messages compact, with threads folded. It speeds up the morning read.
17. Privacy mode for notifications. Notifications show only the space name. It helps during screen shares.
18. Meeting join reminder with one click join. Webex sends a calendar reminder that opens a browser. See S17.
19. Quick switcher with recent spaces first. It exists as the command palette and gets a recency rank.
20. Diagnostics panel. It shows the Mercury state, the last sync, rate limit waits and the cache size. It shortens bug reports.

## Specs for P0 and P1 features

Each spec covers one or more matrix entries that are not done. Specs S01 to S08 are P0 work. Specs S09 to S22 are P1 work. S01 also covers the P1 entry MSG-24 because both share the read marker.

### S01 Unread state synced with Webex

Covers MSG-11 and MSG-24.

#### User story
As a user I want rustyex to show the same unread spaces as the Webex app. When I read a space in rustyex, the Webex app on my phone shows it as read too.

#### UI
- The sidebar badge counts unread messages after my last seen message on the server.
- The timeline shows a line with the text "New" above the first unread message. The line stays until I leave the space.
- A pill "Jump to first unread" shows at the top of the timeline when the first unread message is out of view. Shift+Escape marks the space read and hides the pill.
- Opening a space marks it read after the newest message was visible for one second.

#### API and events
- The bridge calls `webex.memberships.listWithReadStatus({roomId})` for each active space at start. It reads `lastSeenId` and `lastSeenDate` for my membership. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-memberships/src/memberships.js
- The bridge calls `webex.memberships.updateLastSeen(message)` when rustyex marks a space read.
- Mercury delivers an acknowledge activity when another client of mine reads a space. The Rust Mercury mapper adds a `ReadMarkerMoved { room_id, message_id }` event for verb `acknowledge` when the actor is me. The payload field names are unconfirmed.
- The bridge setting "Extended Webex features" is on by default. Without the bridge, rustyex falls back to local markers. This is the current behavior.

#### Data model
```sql
ALTER TABLE read_markers ADD COLUMN last_seen_id TEXT;
ALTER TABLE read_markers ADD COLUMN source TEXT NOT NULL DEFAULT 'local'; -- 'local' or 'server'
```

#### Tauri commands
- `set_server_read_marker(room_id: String, message_id: String, seen_at: String) -> CmdResult<()>` stores a marker that the bridge read.
- `first_unread(room_id: String) -> CmdResult<Option<String>>` returns the id of the first unread message.
- `mark_read` stays. It now emits `readMarkerChanged` so the bridge can call `updateLastSeen`.

#### Edge cases
- A space with more unread messages than the cache holds. rustyex shows "99+" and loads older pages when the user jumps.
- The server marker points to a deleted message. rustyex uses `lastSeenDate` instead.
- The bridge is off or fails. rustyex keeps local markers and shows no error.
- My own messages never count as unread.

#### Tests
- store.rs unit tests for unread counts with server markers and with deleted marker messages.
- mercury.rs mapping test with a fixture acknowledge activity.
- A mock bridge in mock.ts that returns read status, checked in demo mode.

### S02 Cache that matches the server

Covers MSG-12, ADM-01 and MOB-02.

#### User story
As a user I want edits and deletes by other people to show at once. Messages that Webex deleted by retention must leave my disk too. When I am offline I want to read cached spaces.

#### UI
- An edited message shows "Edited" next to the time. This exists for my own edits.
- A banner "Offline. Showing saved messages." shows at the top of the main area when the connection is offline.
- Deleted messages leave the timeline without a placeholder.

#### API and events
- Capture real Mercury frames for an edit and add them as fixtures in crates/webex-api/tests/fixtures. Then map the edit activity to `MessageUpdated { message_id, room_id }`. The parent type `edit` is unconfirmed. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-mercury
- On `MessageUpdated` the engine calls `GET /messages/{messageId}` and upserts the row.
- A daily reconcile job pages `GET /messages?roomId=` for the 50 most active spaces back to the oldest cached message. Rows missing on the server get deleted. Source https://developer.webex.com/docs/api/v1/messages

#### Data model
```sql
CREATE TABLE sync_state (room_id TEXT PRIMARY KEY, reconciled_at INTEGER, oldest_cached INTEGER);
```

#### Tauri commands
- `reconcile_room(room_id: String) -> CmdResult<u32>` returns the number of removed messages.
- The existing `messageUpdated` core event carries edits by others.

#### Edge cases
- An edit arrives before the original post. The engine fetches and inserts the message.
- The reconcile job hits HTTP 429. It waits for `Retry-After` and continues later.
- A space I left. The engine removes it and its messages.

#### Tests
- mercury.rs tests with the captured edit fixture.
- sync.rs wiremock test that an edit event updates the store and emits `messageUpdated`.
- sync.rs wiremock test that reconcile removes a message missing on the server.

### S03 Space menu and person menu parity

Covers SPC-24, SPC-15, SPC-07 and SPC-08.

#### User story
As a user I want the three dots next to a space or a person to offer the same actions as Webex. I want to copy IDs and links for spaces, direct spaces and my personal room.

#### UI
- The space menu has these groups in this order.
  1. Pin, Mute or notification level, Mark as read, Mark as unread, Move to folder.
  2. Copy space link, Copy space ID, Copy meeting link, Copy SIP address.
  3. Add people, Edit name and description, Space details, Lock or Unlock for moderators.
  4. Leave and Delete in red.
- The person menu has View profile, Message, Audio call, Video call, Copy email, Copy person ID, Add to space. A direct space row adds Hide, Pin, Mute, Mark as read and Mark as unread.
- The People tab menu adds Make moderator or Remove moderator for moderators.
- The personal room dialog shows link, SIP address, meeting number and host PIN, each with a copy button. This exists.
- Right click and the three dots open the same menu. Shift+F10 opens it for the focused row.

#### API and events
- Hide uses `PUT /memberships/{membershipId}` with `isRoomHidden: true`. Source https://developer.webex.com/docs/api/v1/memberships
- Moderator uses `PUT /memberships/{membershipId}` with `isModerator`.
- Lock uses `PUT /rooms/{roomId}` with `isLocked`. Source https://developer.webex.com/docs/api/v1/rooms
- Mercury sends the verbs `assignModerator`, `unassignModerator`, `lock` and `unlock`. They map to `RoomUpdated` already.

#### Data model
```sql
ALTER TABLE rooms ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN my_membership_id TEXT;
ALTER TABLE rooms ADD COLUMN is_moderator INTEGER NOT NULL DEFAULT 0;
```

#### Tauri commands
- `hide_direct(room_id: String, hidden: bool) -> CmdResult<()>`
- `set_moderator(membership_id: String, moderator: bool) -> CmdResult<MemberView>`
- `set_locked(room_id: String, locked: bool) -> CmdResult<()>`

#### Edge cases
- Hide on a group space is not offered.
- A hidden direct space comes back when a new message arrives. Webex does the same. This is unconfirmed.
- The last moderator cannot remove their own role. The API error shows as a toast.

#### Tests
- client.rs wiremock tests for the three PUT bodies.
- A Svelte component test for the menu item order with a moderator and a non moderator.

### S04 Reliable calls and device choice

Covers MTG-02 and MTG-10.

#### User story
As a user I want to pick my microphone, camera and speaker before and during a call. I want a clear message and a browser fallback when media fails.

#### UI
- A pre-join sheet shows the camera preview, a microphone level meter and three device menus. It has Join with video, Join with audio only and Open in browser.
- The call footer has a chevron next to mute and camera. It opens the device menu.
- rustyex remembers the last devices in settings.
- When the other side cannot see me, the call view shows "Your camera is not sent" with Retry and Open in browser.

#### API and events
- `navigator.mediaDevices.enumerateDevices()` and the `devicechange` event.
- `mediaHelpers.createMicrophoneStream({deviceId})` and `createCameraStream({deviceId})`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/media-helpers
- Switching a device during a call creates a new stream and calls `meeting.publishStreams`. The old stream stops.
- Speaker choice uses `HTMLMediaElement.setSinkId`. WKWebView support is unconfirmed.

#### Data model
New settings keys `micDeviceId`, `cameraDeviceId`, `speakerDeviceId` in settings.toml.

#### Tauri commands
None. Settings use `save_settings`.

#### Edge cases
- A saved device is gone. rustyex falls back to the default and shows a toast.
- macOS denied the camera. The sheet links to System Settings with `x-apple.systempreferences:com.apple.preference.security?Privacy_Camera`.
- No device labels before the first permission grant. rustyex asks for permission first.

#### Tests
- calls/mock.ts gains fake devices. Demo mode `?demo&call=video` shows the sheet.
- Unit tests for device fallback in a pure function.

### S05 Directory search that finds colleagues

Covers PPL-01.

#### User story
As a user I want to find any colleague in my organization by first name, last name, full name or email.

#### UI
- People results show in the command palette, the search panel and the add people dialog. This exists.
- Each result shows name, title, department and presence.
- An empty result says "No person found. Try the email address."

#### API and events
- `GET /people?displayName=` matches names that start with the query. Source https://developer.webex.com/docs/api/v1/people
- rustyex sends up to three queries in parallel. The first uses the full query. The second uses the last word. The third uses the email when the query has an at sign. rustyex merges and ranks the results.
- `GET /people?email=` finds people in my org only.
- The DSS plugin in the JS SDK offers `search` with full text. rustyex uses it through the bridge when the REST results are empty. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-dss/src/dss.ts
- People from cached memberships and messages match locally at once.

#### Data model
```sql
CREATE VIRTUAL TABLE people_fts USING fts5(display_name, email, content='people', content_rowid='rowid');
ALTER TABLE people ADD COLUMN title TEXT;
ALTER TABLE people ADD COLUMN department TEXT;
```

#### Tauri commands
- `search_people(query: String) -> CmdResult<Vec<PersonView>>` keeps its signature and merges local and remote results.

#### Edge cases
- The query has one character. Only local results show.
- A person in another org. Only an exact email works through REST.
- HTTP 429 during typing. The debounce grows to 600 ms.

#### Tests
- sync.rs wiremock test that a two word query sends both requests and merges by id.
- store.rs test for local people search.

### S06 Full history search

Covers SRC-01, SRC-02 and SRC-03.

#### User story
As a user I want to search all my messages and files with filters, also when a space is old.

#### UI
- The search panel has filter chips for From, In, Date, Has file and Mentions me.
- The query field accepts `from:`, `in:`, `before:`, `after:` and `has:file` tokens.
- A status line shows how much history is indexed, for example "Indexed 12,400 messages back to March 2024".
- File results show name, size, space and date. Enter opens the message.

#### API and events
- A backfill worker pages `GET /messages?roomId=&before=` for every space, newest spaces first. It runs when the app is idle and stops on HTTP 429. Source https://developer.webex.com/docs/api/v1/messages
- File names come from HEAD on each file URL. This exists as `file_info`.
- Server search through the internal search plugin needs a KMS search key. It stays out of scope. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-search/src/search.js

#### Data model
```sql
CREATE TABLE files (url TEXT PRIMARY KEY, message_id TEXT NOT NULL, room_id TEXT NOT NULL, name TEXT, size INTEGER, mime TEXT, created INTEGER NOT NULL);
CREATE VIRTUAL TABLE files_fts USING fts5(name, content='files', content_rowid='rowid');
ALTER TABLE sync_state ADD COLUMN backfill_done INTEGER NOT NULL DEFAULT 0;
```

#### Tauri commands
- `search(query: String, filters: SearchFilters) -> CmdResult<Vec<SearchHit>>` with `SearchFilters { from: Option<String>, room_id: Option<String>, after: Option<String>, before: Option<String>, has_file: bool, mentions_me: bool }`.
- `search_files(query: String, room_id: Option<String>) -> CmdResult<Vec<FileHit>>`
- `index_status() -> CmdResult<IndexStatus>`
- `set_backfill(enabled: bool) -> CmdResult<()>`

#### Edge cases
- Large accounts. The worker limits itself to 2 requests per second.
- The user turns backfill off. The cache keeps what it has.
- The disk is full. The worker stops and shows a toast.

#### Tests
- store.rs tests for each filter.
- sync.rs wiremock test that backfill stops at the first page with no messages.

### S07 Keyboard and accessibility

Covers ACC-01, ACC-02 and ACC-03.

#### User story
As a keyboard or screen reader user I want to reach every action without a mouse. I want larger text.

#### UI
- A shortcut sheet opens with Cmd+/. It lists all shortcuts.
- New shortcuts.
  1. Cmd+1 to Cmd+4 switch Messaging, Threads, Meetings and Mentions.
  2. Cmd+N creates a space. Cmd+Shift+N messages a person.
  3. Up arrow in an empty composer edits my last message.
  4. J and K move the focus between messages. E edits, R replies in a thread, Q quotes.
  5. Cmd+Shift+A jumps to the next unread space.
  6. Cmd+Plus and Cmd+Minus zoom. Cmd+0 resets.
- New messages are announced in a polite live region for the open space.
- Settings get a text size slider from 12 to 20 px.

#### API and events
None.

#### Data model
New settings keys `fontSize` and `zoom`. Custom shortcuts come later with key `shortcuts`, a map from action id to key chord.

#### Tauri commands
None. Zoom uses `WebviewWindow::set_zoom`.

#### Edge cases
- Shortcuts must not fire while typing, except Cmd chords.
- Conflicts with macOS system shortcuts. Cmd+H and Cmd+Q stay with the OS.

#### Tests
- A keymap module with a pure resolver. Unit test chords and the typing guard.
- Run the chrome devtools a11y audit in demo mode before each release.

### S08 OAuth login and token storage

Covers ACT-02 and ACT-04.

#### User story
As a user I want to log in once in the browser and stay logged in. A personal access token ends after 12 hours. I want the token stored only in the keychain.

#### UI
- The login screen has "Log in with Webex" as the main button. "Use an access token" stays as a second option.
- During login the screen shows "Waiting for the browser" with Cancel.
- When the refresh token ends, a dialog asks to log in again. The cache stays.

#### API and events
- rustyex opens `https://webexapis.com/v1/authorize` with `client_id`, `response_type=code`, `redirect_uri`, `scope` and `state`. Source https://developer.webex.com/docs/integrations
- The redirect goes to `http://127.0.0.1:<port>/callback` on a one shot local listener. A custom scheme `rustyex://oauth` is the fallback.
- rustyex exchanges the code at `POST /v1/access_token`. It refreshes with `grant_type=refresh_token` before `expires_in` ends. It uses the returned `expires_in` and `refresh_token_expires_in` values.
- Webex supports the authorization code flow with PKCE. rustyex sends `code_challenge` and `code_challenge_method=S256`. Source https://developer.webex.com/docs/login-with-webex
- The PKCE guide says the redirect carries the code in the URI fragment. A loopback server cannot read a fragment. The callback page then runs a small script that posts the fragment to the listener. This is unconfirmed until tested.
- The refresh request on the integrations page sends `client_secret`. Whether a PKCE refresh works without the secret is unconfirmed.
- Scopes are listed in the security section.

- The SDK storage adapter keeps only the device entry. It drops the credentials namespace. The SDK gets the token from `access_token` at each start.

#### Data model
The keychain entry stores JSON with `access_token`, `refresh_token`, `expires_at` and `refresh_expires_at`. Settings keep `oauthClientId`.

#### Tauri commands
- `login_oauth() -> CmdResult<MeView>` opens the browser and waits.
- `cancel_login() -> CmdResult<()>`
- `auth_status() -> CmdResult<AuthStatus>` with kind `pat` or `oauth` and the expiry time.
- `access_token` returns a fresh token and refreshes first when needed.

#### Edge cases
- The port is busy. rustyex tries the next of three registered ports.
- The user closes the browser. Cancel or a 5 minute timeout ends the wait.
- Refresh fails with HTTP 400. rustyex asks for login again.
- The call SDK holds an old token. rustyex calls the SDK credential update after each refresh. The SDK method is unconfirmed.

#### Tests
- auth.rs tests with wiremock for exchange, refresh and expiry.
- A test that the token never appears in logs, with a tracing capture.
- A vitest test that the storage adapter refuses keys of the credentials namespace.

### S09 Reactions and read receipts through the SDK bridge

Covers MSG-08 and MSG-10.

#### User story
As a user I want to see and add emoji reactions. In a direct space I want to see when the other person read my message.

#### UI
- Reactions show as pills under the message with emoji and count. A click toggles my reaction. Hover lists the people.
- The message toolbar gets a smile button with six quick reactions and a full picker.
- In a direct space a small avatar of the other person sits under the last message they read. In group spaces the details popover lists who read the message.

#### API and events
- The bridge uses the full `webex` SDK entry. The internal conversation plugin arrives through `plugin-memberships`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/webex.js
- Add uses `webex.internal.conversation.addReaction(conversation, displayName, parentActivity, actorId, recipientId)`. Delete uses `deleteReaction`. Read uses `getReactionSummaryByParentId`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js
- Read receipts use `webex.memberships.listWithReadStatus`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-memberships/src/memberships.js
- The bridge listens to SDK events for new reactions and acknowledges and forwards them with `invoke`.

#### Data model
```sql
CREATE TABLE reactions (message_id TEXT NOT NULL, emoji TEXT NOT NULL, person_id TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (message_id, emoji, person_id));
CREATE TABLE seen_by (room_id TEXT NOT NULL, person_id TEXT NOT NULL, last_seen_id TEXT, last_seen_at INTEGER, PRIMARY KEY (room_id, person_id));
```

#### Tauri commands
- `store_reactions(message_id: String, reactions: Vec<ReactionView>) -> CmdResult<()>`
- `store_seen_by(room_id: String, rows: Vec<SeenView>) -> CmdResult<()>`
- `reactions_for(room_id: String) -> CmdResult<Vec<ReactionSummary>>` serves the addon. `MessageView` stays unchanged.

#### Edge cases
- The bridge is off. Reaction pills do not show and the button hides.
- An org policy turns read receipts off. rustyex shows nothing.
- Webex supports a fixed reaction set in some versions. The set is unconfirmed.

#### Tests
- A bridge interface in TypeScript with a mock implementation. Unit test the reaction toggle logic.
- store.rs test for reaction summaries.

### S10 Flags, reminders and read later

Covers MSG-15 and MSG-16.

#### User story
As a user I want to flag a message, get a reminder for it later and keep a read later list.

#### UI
- The message toolbar gets a flag button and a "Remind me" menu with 20 minutes, 1 hour, 3 hours, tomorrow at 9 and a custom time.
- A new rail item "Saved" lists flagged messages, reminders and read later items in three tabs.
- A due reminder shows a desktop notification and a badge on Saved.

#### API and events
- Flags sync through `webex.internal.flag.create`, `list` and `delete` when the bridge is on. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-flag/src/flag.js
- Reminders and read later stay local. Webex has reminders but no known API. Source https://help.webex.com/en-us/article/1j3p8o

#### Data model
```sql
CREATE TABLE saved (message_id TEXT NOT NULL, kind TEXT NOT NULL, due_at INTEGER, created INTEGER NOT NULL, remote_id TEXT, PRIMARY KEY (message_id, kind));
```

#### Tauri commands
- `save_message(message_id: String, kind: String, due_at: Option<String>) -> CmdResult<()>`
- `unsave_message(message_id: String, kind: String) -> CmdResult<()>`
- `saved(kind: Option<String>) -> CmdResult<Vec<SavedView>>`

#### Edge cases
- The app is closed when a reminder is due. It fires at the next start with the text "Missed reminder".
- The flagged message gets deleted. The entry shows "Message deleted".
- Webex limits flags to 200. This figure is unconfirmed. rustyex warns at 190.

#### Tests
- store.rs tests for due reminder queries.
- A Rust test of the reminder scheduler with a fake clock.

### S11 Composer, outbox and offline queue

Covers MSG-17, MSG-18, MSG-19, FIL-02 and MOB-03.

#### User story
As a user I want drafts to survive a restart, a formatting toolbar, many files per send, scheduled send and a queue when I am offline.

#### UI
- A toolbar with bold, italic, code, code block, link, list and quote. It inserts Markdown. Cmd+B, Cmd+I, Cmd+Shift+C and Cmd+K on a selection work.
- The send button has a chevron with "Send later". It opens a time picker.
- Spaces with a draft show a pencil icon in the sidebar.
- A pending message shows with a clock icon and "Sending" or "Scheduled for 9 AM". It has Cancel and Send now.
- Several files show as chips. Send posts the text with the first file and one message per further file.

#### API and events
- `POST /messages` for each outbox item. Source https://developer.webex.com/docs/api/v1/messages

#### Data model
```sql
CREATE TABLE drafts (scope TEXT PRIMARY KEY, markdown TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE outbox (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, parent_id TEXT, markdown TEXT NOT NULL, files TEXT NOT NULL DEFAULT '[]', due_at INTEGER, state TEXT NOT NULL, error TEXT, created INTEGER NOT NULL);
```
Files in the outbox are copied to the app data folder until they are sent.

#### Tauri commands
- `save_draft(scope: String, markdown: String) -> CmdResult<()>`
- `drafts() -> CmdResult<Vec<DraftView>>`
- `queue_message(room_id: String, parent_id: Option<String>, markdown: String, files: Vec<UploadFile>, due_at: Option<String>) -> CmdResult<OutboxView>`
- `cancel_outbox(id: String) -> CmdResult<()>`
- `outbox() -> CmdResult<Vec<OutboxView>>`

#### Edge cases
- The app is closed at the due time. rustyex sends at the next start and marks the message as late.
- Send fails with HTTP 400 or 403. The item stays with an error and Retry.
- A file over 100 MB. rustyex rejects it before upload. The Webex file size limit is unconfirmed.

#### Tests
- store.rs tests for outbox state changes.
- sync.rs wiremock test that the queue sends in order after a reconnect.

### S12 Forward a message

Covers MSG-13.

#### User story
As a user I want to forward a message with its files to another space or person.

#### UI
- "Forward" in the message menu opens a picker for spaces and people with a comment field.
- The forwarded message starts with "Forwarded from <author> in <space>" in a quote.

#### API and events
- rustyex downloads each file with the token and posts it again with `POST /messages`. Source https://developer.webex.com/docs/api/v1/messages

#### Data model
None.

#### Tauri commands
- `forward_message(message_id: String, target_room_id: Option<String>, target_email: Option<String>, comment: String) -> CmdResult<MessageView>`

#### Edge cases
- Files that are still being scanned. rustyex waits as in FIL-06.
- The target is a person without a direct space. rustyex uses `toPersonEmail`.

#### Tests
- sync.rs wiremock test with one text message and one file message.

### S13 Adaptive cards and bots

Covers MSG-20, MSG-21 and INT-01.

#### User story
As a user I want to see and use cards that bots post.

#### UI
- A card renders inside the message with the Adaptive Cards JS renderer and the rustyex theme tokens.
- Submit buttons show a spinner and then "Sent".
- Unsupported card elements show the fallback text.

#### API and events
- Read `attachments` of the message. Source https://developer.webex.com/docs/api/v1/messages
- `POST /attachment/actions` with `type: "submit"`, `messageId` and `inputs`. Source https://developer.webex.com/docs/api/v1/attachment-actions

#### Data model
```sql
ALTER TABLE messages ADD COLUMN attachments TEXT; -- JSON
```

#### Tauri commands
- `submit_card(message_id: String, inputs: serde_json::Value) -> CmdResult<()>`
- `message_cards(room_id: String) -> CmdResult<Vec<CardView>>` serves the addon. `MessageView` stays unchanged.

#### Edge cases
- `Action.OpenUrl` opens only https links through `open_external`.
- Card images load through the same CSP as other images.

#### Tests
- client.rs wiremock test for the attachment action body.
- A fixture card rendered in demo mode.

### S14 Teams

Covers SPC-11.

#### User story
As a user I want to browse my teams, see all team spaces and join spaces of a team.

#### UI
- The sidebar shows a team as a section with its color. A team header click opens a team page.
- The team page lists joined and not joined spaces, members and the description.

#### API and events
- `GET /teams`, `GET /rooms?teamId=`, `GET /team/memberships?teamId=`. Source https://developer.webex.com/docs/api/v1/teams
- Joining a team space uses `POST /memberships` for myself. This is unconfirmed for non moderators.

#### Data model
```sql
CREATE TABLE team_members (team_id TEXT NOT NULL, person_id TEXT NOT NULL, is_moderator INTEGER NOT NULL, PRIMARY KEY (team_id, person_id));
```

#### Tauri commands
- `team(team_id: String) -> CmdResult<TeamView>`
- `join_space(room_id: String) -> CmdResult<RoomView>`

#### Edge cases
- Archived teams. The API state for archive is unconfirmed. rustyex hides teams without spaces.

#### Tests
- client.rs wiremock test for team spaces with paging.

### S15 Favorites, sections and notification levels

Covers SPC-16, SPC-17 and SPC-18.

#### User story
As a user I want my favorites and notification levels to match the Webex app. I want sections or folders to sort spaces.

#### UI
- The space menu has "Notifications" with All messages, Mentions only and Off.
- Pin becomes Favorite when the bridge is on. Favorites sync with Webex.
- Local folders stay. A note in settings says that Webex sections do not sync.

#### API and events
- Mute levels use `conversation.muteMessages`, `muteMentions`, `unmuteMessages` and `unmuteMentions`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-conversation/src/conversation.js
- Favorites use a conversation tag. The call is not in the plugin method list and needs a direct conversation update. This is unconfirmed.
- Mercury delivers favorite, unfavorite and update verbs. They map to `RoomUpdated` today.

#### Data model
```sql
ALTER TABLE room_prefs ADD COLUMN notify TEXT NOT NULL DEFAULT 'all'; -- all, mentions, off
ALTER TABLE room_prefs ADD COLUMN synced INTEGER NOT NULL DEFAULT 0;
```

#### Tauri commands
- `set_room_prefs` keeps its signature. `RoomPrefs` gains `notify`.

#### Edge cases
- The bridge fails. rustyex keeps the local value and marks it not synced.
- The setting changed in another client. The `RoomUpdated` event refreshes it.

#### Tests
- store.rs tests that notification levels gate desktop notifications.

### S16 Files tab and file scanning

Covers FIL-05 and FIL-06.

#### User story
As a user I want all files of a space in one list. Downloads must work while Webex scans a new file.

#### UI
- The Files tab gets a grid and a list view, a type filter and a name filter.
- A file that Webex scans shows "Scanning" and retries.

#### API and events
- The backfill worker of S06 fills the `files` table.
- A file GET that answers HTTP 423 waits for `Retry-After` and retries three times. Source https://developer.webex.com/docs/api/v1/messages

#### Data model
Uses the `files` table of S06.

#### Tauri commands
- `room_files(room_id: String) -> CmdResult<Vec<FileHit>>` returns rows from `files`.

#### Edge cases
- A file blocked by policy answers HTTP 410 or 403. rustyex shows "Blocked by your organization". The codes are unconfirmed.

#### Tests
- client.rs wiremock test for 423 then 200.

### S17 Schedule and manage meetings

Covers MTG-05, MTG-06 and MTG-20.

#### User story
As a user I want to schedule, edit and cancel meetings, and get a reminder with a Join button.

#### UI
- The Meetings view gets a week calendar beside the list. "Schedule" opens a form with title, start, duration, invitees, recurrence and space.
- A meeting row menu has Edit, Copy link, Copy invitation and Cancel.
- One minute before the start a notification shows "Join". A click joins in rustyex.

#### API and events
- `POST /meetings`, `PUT /meetings/{meetingId}`, `DELETE /meetings/{meetingId}`. Source https://developer.webex.com/docs/api/v1/meetings
- `GET /meetings` every 5 minutes for the next 24 hours.

#### Data model
```sql
CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, web_link TEXT, sip TEXT, room_id TEXT, notified INTEGER NOT NULL DEFAULT 0);
```

#### Tauri commands
- `create_meeting(input: NewMeeting) -> CmdResult<MeetingView>`
- `update_meeting(meeting_id: String, input: NewMeeting) -> CmdResult<MeetingView>`
- `cancel_meeting(meeting_id: String) -> CmdResult<()>`

#### Edge cases
- Recurring series and single occurrences have different ids. Edit asks "This meeting or the series".
- Time zones. rustyex sends ISO 8601 with offset and the `timezone` field.

#### Tests
- client.rs wiremock tests for the three calls.

### S18 Host controls and gallery

Covers MTG-08 and MTG-11.

#### User story
As a host I want to admit people from the lobby. As a participant I want to see each person in their own tile.

#### UI
- A lobby banner shows "2 people waiting" with Admit all and a list.
- The video area switches between Speaker and Gallery layouts. Gallery shows up to 9 tiles.

#### API and events
- `meeting.admit(memberIds)` in the meetings plugin. The REST fallback is `POST /meetingParticipants/admit`. Source https://developer.webex.com/docs/api/v1/meeting-participants
- Multistream join and remote media groups in the meetings plugin. Option names are unconfirmed. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/plugin-meetings

#### Data model
None.

#### Tauri commands
None. All logic stays in src/lib/calls.

#### Edge cases
- Multistream is off for the site. rustyex falls back to the single mixed video.
- CPU load. Gallery drops to 360p tiles above 4 people.

#### Tests
- calls/mock.ts gains lobby members and several remote tiles.

### S19 Recordings

Covers MTG-14.

#### User story
As a user I want to find and play my meeting recordings.

#### UI
- The Meetings view has a Recordings tab with title, date, duration and size. Play opens the stream link in the browser. Download saves the file.

#### API and events
- `GET /recordings` and `GET /recordings/{recordingId}`. Source https://developer.webex.com/docs/api/v1/recordings

#### Data model
None. Results stay in memory.

#### Tauri commands
- `recordings(from: String, to: String) -> CmdResult<Vec<RecordingView>>`

#### Edge cases
- Download links expire. rustyex fetches details again before each download.

#### Tests
- client.rs wiremock test for the list with paging.

### S20 Webex Calling

Covers CAL-03 and CAL-04.

#### User story
As a user with a Webex Calling license I want to make and receive phone calls and see my call history.

#### UI
- A new rail item "Calling" shows a dial pad, call history and voicemail later.
- Phone numbers in profiles become call links.

#### API and events
- The calling package of the JS SDK with `CallingClient` and `CallHistory`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/calling/src
- The OAuth scopes need `spark:webrtc_calling` and `spark:calls_read`. This is unconfirmed for the calling package.

#### Data model
None. History stays in memory.

#### Tauri commands
None.

#### Edge cases
- No Webex Calling license. The Calling item hides.
- A call during a meeting. rustyex offers Hold and switch.

#### Tests
- A mock calling backend for demo mode.

### S21 Presence

Covers PPL-03 and PPL-04.

#### User story
As a user I want to see live presence of my contacts and set my own availability.

#### UI
- The avatar menu has Available, Busy, Do not disturb and Away with durations 30 minutes, 1 hour, 2 hours, today and custom.
- Do not disturb in rustyex also silences rustyex notifications.

#### API and events
- `webex.internal.presence.subscribe(personIds)` for live updates. `setStatus(status, ttl)` for my availability. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/internal-plugin-presence/src/presence.js
- REST `status` stays the fallback with polling. Source https://developer.webex.com/docs/api/v1/people

#### Data model
None. Presence stays in memory.

#### Tauri commands
None. The bridge feeds `setPresence` in the UI.

#### Edge cases
- People outside my org have no presence.
- The user hides their status in Webex privacy settings. rustyex shows nothing.

#### Tests
- A mock presence bridge in demo mode.

### S22 Notification click opens the space

Covers NOT-03.

#### User story
As a user I want a click on a notification to open the space and the message.

#### UI
- A click focuses the window, opens the space and highlights the message.

#### API and events
- The notification plugin action events. On macOS the plugin support for click handlers is unconfirmed. A fallback stores the last notified space and opens it when the window gets focus within 10 seconds.

#### Data model
None.

#### Tauri commands
- A core event `openMessage { roomId, messageId }` to the UI.

#### Edge cases
- The space was left in between. rustyex shows a toast.

#### Tests
- A manual test in the release checklist.

## UI design system

### Layout regions

1. The nav rail on the left is 64 px wide. It holds the avatar menu, the views Messaging, Threads, Meetings, Mentions, later Saved and Calling, then Settings and the connection dot.
2. The sidebar is 240 to 480 px wide with 350 px default. Its first row has the filter control, a filter icon, the new button and the sort button. A click on the filter icon opens the text field. The room list follows with sections.
3. The rail and the sidebar are one glass surface that runs the full window height, under the window buttons. The top bar covers only the content column. The main area holds the space header with title, tabs Messages, People, Pinned and Files, the Meet button and the space menu. Below it sit the timeline and the composer.
4. The right panel is 300 to 640 px wide. It holds a thread, space details or the second space of the split view.
5. Overlays are the command palette, menus, dialogs, toasts and the call view.

Webex uses the same regions. It puts Calling, Contacts and Vidcast in the rail and shows threads inline or in a panel. Source https://help.webex.com/en-us/article/n6t5wufb. rustyex keeps the rail short and moves rare views into the palette.

### Navigation

- One click or one shortcut reaches each view.
- The palette with Cmd+K finds spaces, people and actions.
- Escape closes the top overlay. A second Escape focuses the composer.
- Back and forward with Cmd+[ and Cmd+] move through visited spaces. This is new.

### Spacing

- A 4 px scale with tokens `--s1` 4 px to `--s8` 32 px.
- Comfortable density uses 56 px rows and 16 px padding. Compact uses 44 px rows and 12 px padding.
- Radius tokens are 6, 8 and 12 px.

### Typography

- Inter, then the system UI font.
- Base size 14 px in comfortable and 13 px in compact. The text size setting scales it from 12 to 20 px.
- The scale is 11, 12, 12.5, 14, 16, 18 and 22 px. Headers use weight 650. Body uses 400 and names use 600.
- Code uses ui-monospace at 0.9 em.

### Colors

- All colors come from tokens in src/styles/theme.css. Components never use raw hex values. The `.at` badge in Sidebar.svelte breaks this rule and gets a token.
- Text on surfaces meets WCAG AA contrast of 4.5 to 1. A test script checks the token pairs.
- The accent of the default copper theme comes from the logo. It is `#a04c22` in light mode and `#e59662` in dark mode. `--accent-hi`, `--accent-lo` and `--accent-grad` give the copper gradient of primary buttons and the Meet button.
- Neutrals are warm graphite. The page background mixes two faint copper glows, `--glow` and `--glow-2`, into `--ambient`.
- Every color theme sets its own accent. Settings, Appearance can replace it with the system accent color through `data-accent="system"`.
- Avatars without a photo draw a muted tint of their hash color over `--bg-elev`. `--av-tint-light` and `--av-tint-dark` set the strength. The soft theme lowers both.
- Status colors are ok green, warn amber and danger red. Presence uses the same three plus grey.

### Dark mode

- Themes are system, light and dark. The system theme follows `prefers-color-scheme`.
- theme.css repeats the dark tokens for the system theme. A build step or a shared class removes the copy.
- A high contrast theme is P2.

### Liquid glass

The look follows macOS 26 Tahoe. Floating parts are glass. Content areas stay calm and solid.

Glass parts.
- The surface of the nav rail and the room list, and the composer. The top bar and the space header take the tone of the content.
- Menus, dropdowns, popovers, the emoji picker and the mention list.
- The command palette, the search panel, dialogs and toasts.
- The composer and the call controls.

Solid parts.
- The message list, file cards, the participant list and the video tiles.

Material in src/styles/theme.css.
- Every glass part has the class `glass`. The class draws the material with two pseudo-elements. Components do not draw their own background or shadow.
- `::before` holds the blur, the sheen and the inner glow. It paints under the content. The sheen is a light gradient from the top. The glow is an inset shadow.
- `::after` draws the rim light as a 1 px ring. It is bright on the top left and dim on the bottom right. It never covers text.
- The rail and the room list share one `glass chrome` surface in App.svelte. The space header uses `glass bar`. Both sit flush with the window. They have no ring, no border and no drop shadow.
- Floating parts have three shadow layers in `--glass-shadow`.
- Radius tokens are `--radius-glass` at 14 px for menus and popovers and `--radius-glass-lg` at 20 px for dialogs. The composer is 18 px. Capsules in the top bar are round.
- Motion is short. Dialogs and menus scale in over 0.1 to 0.18 s. `prefers-reduced-motion` turns animation and transition off.

Tokens.

| Token | Use |
| --- | --- |
| `--glass-a` | Opacity of strong surfaces. 84 percent, soft 90 percent, midnight 87 percent. |
| `--glass-a-bar` | Opacity of bars and the rail. 82 percent, soft 90 percent, midnight 87 percent. |
| `--glass-bg`, `--glass-bg-strong` | The surface color of bars and of strong surfaces. |
| `--glass-filter` | `blur(28px) saturate(190%)`. |
| `--glass-sheen` | Top light gradient. |
| `--glass-glow` | Inner glow color. |
| `--glass-rim-hi`, `--glass-rim-lo` | Ends of the rim gradient. |
| `--glass-border` | Border color of glass parts. |
| `--glass-shadow` | Three layers of drop shadow. |
| `--accent-glow` | Glow on accent parts. Empty except in Neon. |
| `--header-shadow` | Soft shadow under the scrolled space header. |
| `--titlebar-h` | Height of the top bar and of the top row of the rail. 44 px. |

Contrast.
- Body text needs 4.5 to 1 over every backdrop, also pure white and pure black.
- Muted text needs 4.5 to 1 over the page colors and a mid gray photo. It needs 3 to 1 over pure white and pure black.
- The shared surface of rail and room list has only the page behind it. It follows the page rule. The test has the surfaces strong, bar, header and chrome.
- src/styles/glassContrast.test.ts mixes each surface over these backdrops for the light and dark side of every color theme. A change to an opacity or a color token must keep the test green.
- The soft theme needs the highest opacity, because its muted text has the lowest contrast.

Reduce transparency.
- Settings, Appearance has Reduce transparency. rustyex also follows `prefers-reduced-transparency` of the system and reacts when it changes.
- Either one sets `data-transparency="reduced"` on the root. Glass parts then draw solid colors, with no blur, ring or glow, and the window material turns off.
- `src/lib/glass.ts` holds the rule. The CSS has a media query for the first paint.

Window material.
- The window is transparent and the Tauri macOS private API is on. Settings, Appearance has Translucent window. It is off by default.
- The material comes from `window_effects` in src-tauri/src/window.rs. It asks Tauri for `LiquidGlassRegular` first and `Sidebar` second. Tauri calls `window-vibrancy`, which adds an NSGlassEffectView behind the web view on macOS 26 and newer. Older systems get the sidebar material.
- The web view is transparent, so the glass shows where the page has no solid color. These are the rail, the top bar and the room list. The page paints `--bg-rail` until the material is on.
- The community plugin tauri-plugin-liquid-glass wraps the same AppKit class and adds tint and material variants. rustyex does not need them, so it does not add the plugin.
- The material is not tested on a real macOS 26 window yet. Browser demos show a fake desktop with `?demo&vibrancy=1`. `?demo&transparency=reduced` shows the solid look.

### Surfaces and separation

- No hard 1 px lines separate the rail, the room list, the top bar and the content. The tone of each surface sets them apart. The resize handles show a soft bar on hover only.
- The space header shows a soft shadow under it, `--header-shadow`, only while messages scroll under it. MessageList reports this through `bind:scrolled`.
- The composer border shows only on focus, in a soft mix of the accent and the glass border.
- The first 44 px of the shared surface are `--titlebar-h`. They keep space for the window buttons and drag the window with `data-tauri-drag-region`.
- The window buttons sit at x 16 px and end at 70 px. On macOS the rail is 80 px wide, so the buttons stay on the shared surface in views without the room list. Other systems keep the 64 px rail.
- Room rows are 60 px high with a 36 px avatar. Preview text is 12 px. Section headers are small plain labels in sentence case without counts. Unread badges are 16 px with no shadow.
- The space header keeps the tabs and Meet. Audio drop in, the bookmarks bar and the summaries are in the space menu.

### Color themes

- Eight themes are in src/styles/theme.css, copper, soft, midnight, catppuccin, neon, aurora, sunset and graphite. Each block overrides the color tokens with `light-dark()`.
- Neon is dark on both sides. It sets `color-scheme: dark` and sets `--accent-glow`, a soft glow on the primary button, the Meet button, the add button, the active rail item and the focused composer. All other themes leave `--accent-glow` empty.
- Aurora has green and teal, sunset has warm pink and orange and graphite is monochrome with a slate accent.
- Each block has the selector `.swatch[data-palette="x"]` in front of `:root[data-palette="x"]`. Settings, Appearance draws small preview swatches with it. A swatch shows the current light or dark side.
- glassContrast.test.ts checks every theme. A new theme needs one block, one entry in `PALETTES` in settings.svelte.ts and one entry in SettingsDialog.svelte.

### Components

- Menus share one component with keyboard support. ContextMenu.svelte and PersonMenu.svelte merge into `Menu.svelte` with item lists from feature modules.
- Dialogs use Modal.svelte.
- Icons come from Icon.svelte.

## Calls and meetings

### SDK integration

- sdk.ts is the only file that imports the SDK. It uses `webex/meetings`. That entry loads `plugin-meetings`, `internal-plugin-voicea`, `plugin-people` and the device and support plugins. Source https://github.com/webex/webex-js-sdk/blob/next/packages/webex/src/meetings.js
- `createBackend` calls `Webex.init` with the token, waits for ready and calls `meetings.register`.
- Outgoing calls use `meetings.create(destination)` with an email, a SIP address or a meeting link. A space meeting uses the SIP address from `GET /rooms/{roomId}/meetingInfo`.
- Incoming calls use the `meeting:added` event with type `INCOMING`.
- Media uses `mediaHelpers.createMicrophoneStream`, `createCameraStream` and `createDisplayStreamWithAudio`, then `joinWithMedia` and `publishStreams`. Source https://github.com/webex/webex-js-sdk/blob/next/packages/@webex/media-helpers
- Task T1.0 in M1 switches calls to the full `webex` entry. Calls and the bridge then share one SDK instance.
- Since 2026-12-17 sdk.ts sets `device.ephemeral` to false and passes a localStorage adapter. The SDK then reuses its device across starts. The same adapter likely stores the SDK credentials too, as the SDK browser default did before. ACT-04 fixes that.

### macOS permissions

1. Info.plist has `NSCameraUsageDescription` and `NSMicrophoneUsageDescription`. This exists.
2. A signed build with the hardened runtime needs the entitlements `com.apple.security.device.camera` and `com.apple.security.device.audio-input`. The Tauri signing page does not list them. This is unconfirmed. Source https://v2.tauri.app/distribute/sign/macos/
3. Screen share needs the Screen Recording permission in System Settings under Privacy and Security. macOS asks on first use.
4. WKWebView must grant media capture to the page. wry handles the WKUIDelegate media decision. The exact behavior per Tauri version is unconfirmed.
5. A dev build from `pnpm tauri dev` runs as the binary. macOS ties permissions to that binary. After a rebuild macOS can ask again.

### App bundle

- `identifier` is `dev.rustyex.app`. Permissions in macOS are tied to the identifier and the signature. Changing either resets them.
- The bundle must ship the Info.plist keys and the entitlements file `src-tauri/entitlements.plist`.

### Screen share limits

- `getDisplayMedia` in WKWebView works on recent macOS with WebKit from Safari 17.6 or later. Older WebKit denies it with `NotAllowedError`. This comes from community reports and is unconfirmed.
- rustyex shows "Screen sharing is not available in this window" and offers the browser. This exists in errors.ts.
- A native capture path with ScreenCaptureKit is a P2 research task.

### Fallbacks

1. In-app calls off in settings opens every meeting in the browser. This exists.
2. A media error during join offers Open in browser with the meeting link.
3. A direct call without a meeting link falls back to the space meeting link.
4. Windows uses WebView2 with full WebRTC. Linux uses WebKitGTK. WebRTC there depends on the distribution build and is unconfirmed. Linux defaults to the browser until a test passes.

## Settings

The list follows the Webex App settings window on desktop. Sources are https://help.webex.com/en-us/article/nmoypobb, https://help.webex.com/en-us/article/nizi9w8, https://help.webex.com/en-us/article/niosssk, https://help.webex.com/en-us/article/njzs6wl, https://help.webex.com/en-us/article/7wr87q and https://developer.webex.com/docs/api/v1/meeting-preferences. Items without a source are unconfirmed. The user took a screenshot of all Webex settings. The team must check this list against it.

Each entry names the Webex setting, who controls it and the rustyex equivalent.

### General

- Start Webex when the computer starts. A client controls it. rustyex adds `autostart` with the Tauri autostart plugin. P2.
- Show Webex in the menu bar or tray. A client controls it. rustyex adds `trayIcon`. P2.
- Language. A client controls it. rustyex is English only for now. P2.
- Time format of 12 or 24 hours. Unconfirmed. rustyex adds `timeFormat`. P2.

### Appearance

- Theme with light, dark and system. rustyex has `theme`. Done.
- Liquid glass look and Reduce transparency. rustyex has `reduceTransparency`. Done.
- Text size. rustyex adds `fontSize`. P1.
- Compact space list. rustyex has `density`. Done.
- Show sections in the space list. rustyex shows folders. Done.

### Messaging

- Send with Enter or with Shift+Enter. rustyex has `sendOnEnter`. Done.
- Show link previews. rustyex adds `linkPreviews`, off by default. P2.
- Read receipts on or off. The server controls it and an admin can lock it. rustyex shows the server value through the bridge. P2.
- Show thread replies in the timeline. rustyex has `showThreadReplies`. Done.
- Group messages within a time span. rustyex has `groupMinutes`. Done.

### Notifications

- Messages in group spaces, direct spaces and mentions with All, Mentions only and Off. rustyex adds `notifyGroup`, `notifyDirect` and per space levels. P1.
- Notification sound per type. rustyex adds `soundMessage`, `soundMention` and `soundCall`. P2.
- Meeting reminders. rustyex adds `meetingReminderMinutes`. P1.
- Show message preview in notifications. rustyex adds `notificationPreview`. P2.
- Desktop notifications on or off. rustyex has `notifications`. Done.

### Availability and privacy

- Do not disturb with a duration. Webex offers it in the avatar menu. rustyex adds it in S21. P1.
- Share my status with others. The server controls it. rustyex links to the Webex settings page. P2.

### Audio

- Microphone, speaker and ringer device. rustyex adds `micDeviceId`, `speakerDeviceId` and `ringerDeviceId`. P0 for mic and speaker.
- Noise removal. rustyex keeps browser noise suppression on and adds `noiseRemoval`. P2.
- Automatic microphone volume. Unconfirmed. Not planned.

### Video

- Camera. rustyex adds `cameraDeviceId`. P0.
- Mirror my video. rustyex adds `mirrorSelfView`, on by default. P2.
- Virtual background and blur. rustyex adds `backgroundEffect`. P2.

### Meetings

- Join behavior such as mute on join and camera off on join. rustyex adds `joinMuted` and `joinVideoOff`. P1.
- Use the browser for meetings. rustyex has `inAppCalls`. Done.
- Personal room options such as auto lock and host PIN. The REST API controls them with `PUT /meetingPreferences/personalMeetingRoom`. rustyex shows them read only first. P2.
- Default audio and video options of scheduled meetings. `PUT /meetingPreferences/audio` and `/video`. P2.

### Calling

- Call forwarding, voicemail and do not disturb for Webex Calling. The calling package has `CallSettings`. P2.
- Default calling app. Webex Calling only. Not planned.

### Accessibility

- Keyboard shortcuts. rustyex adds `shortcuts`. P2 for custom keys.
- Screen reader announcements. rustyex adds `announceMessages`. P1.
- Reduced motion. rustyex follows the OS. Done.

### Accounts

- Sign out. Done.
- OAuth client id. rustyex has `oauthClientId`. It becomes part of the login flow in S08. P0.
- Extended Webex features. rustyex adds `bridge`, on by default, to turn the bridge on or off. P0 because S01 needs it.

## Security and privacy

### Token storage

- The keychain holds the token under service `rustyex` and user `token`. With OAuth the entry holds a JSON object with both tokens and expiry times.
- `RUSTYEX_TOKEN` stays for development. Release builds print a warning at start when it is set.
- Logout deletes the keychain entry. A new setting "Delete cached messages at logout" deletes cache.db too. It is on by default.

### Token in the webview

- The call SDK needs the token in the webview. `access_token` returns it.
- rustyex sets a CSP in tauri.conf.json. Source https://v2.tauri.app/security/csp/. The production value is below.
```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https: asset: http://asset.localhost; media-src 'self' blob: mediastream: data:;
font-src 'self' data:; worker-src 'self' blob:; child-src 'self' blob:;
connect-src 'self' ipc: http://ipc.localhost https: wss: blob: data:;
object-src 'none'; base-uri 'self'; form-action 'self'
```
- connect-src allows https: and wss: broadly. The calls SDK talks to customer site hosts and media hosts that change by region and by tenant. A host list would break calls for some tenants. The strict parts stay. Scripts load only from 'self', so injected script cannot load from another host. object-src is none.
- The SDK starts under this CSP. On 2026-12-17 a headless Chrome test served the built app with this CSP as a header. The probe ?demo&sdkProbe=1 loaded calls/sdk.ts and initialized it with a fake token. The SDK reached ready and the browser reported no CSP violations. The test ran without network access. It covers the start of the SDK, not a full call.
- script-src has no 'unsafe-eval'. The SDK needs no eval at start.
- Markdown goes through DOMPurify before render. This exists in markdown.ts.
- Links in messages open only through `open_external`, which allows https and the Downloads folder.

### OAuth integration flow

- Users register their own integration at developer.webex.com, or rustyex ships a project integration. Source https://developer.webex.com/docs/integrations
- Webex supports the authorization code flow with PKCE. rustyex uses it. Source https://developer.webex.com/docs/login-with-webex
- The refresh call on the integrations page sends the client secret. A shipped secret is not secret on a desktop. If refresh needs it, the shipped secret is an accepted risk, and users who need more can bring their own client id.
- The redirect uses a loopback port on 127.0.0.1.

### Scopes

- `spark:all` covers messaging, Mercury and the SDK. The SDK and WDM need it. This is unconfirmed for each service.
- `spark:kms` covers the KMS for the bridge.
- `meeting:schedules_read` and `meeting:schedules_write` cover meetings.
- `meeting:preferences_read` covers the personal room.
- `meeting:recordings_read`, `meeting:transcripts_read` and `meeting:summaries_read` cover recordings and summaries.
- `spark:people_read` covers the directory.
- `spark:calls_read`, `spark:calls_write` and `spark:webrtc_calling` cover Webex Calling.
The scope names come from the scope list on https://developer.webex.com/docs/integrations.

### What goes to disk

1. `cache.db` in the app data folder holds messages, people, spaces, read markers and prefs in plain text. The macOS path is `~/Library/Application Support/dev.rustyex.app/cache.db`.
2. `settings.toml` in the config folder. It holds no secrets.
3. Downloaded files in the Downloads folder.
4. Webview storage holds layout and collapsed sections in localStorage. It also holds the SDK device. SDK source shows that it likely holds the SDK credentials with the access token. ACT-04 removes the credentials.
5. Logs go to stdout. A log file setting is P2. Logs never hold tokens or message text.

A P2 task encrypts cache.db with SQLCipher and a key in the keychain.

### Privacy

- rustyex sends no telemetry.
- Link previews fetch third party pages and stay off by default.
- The WDM device name is "rustyex". Webex admins can see it.

## Packaging, signing, notarization and auto-update

### macOS

1. Build a universal binary with `pnpm tauri build --target universal-apple-darwin` in CI only.
2. Sign with a Developer ID Application certificate. Enable the hardened runtime. Add entitlements for camera and audio input. Source https://v2.tauri.app/distribute/sign/macos/
3. Notarize with an App Store Connect API key through the Tauri bundler env vars `APPLE_API_KEY`, `APPLE_API_ISSUER` and `APPLE_API_KEY_PATH`.
4. Ship a DMG and the app archive for the updater.

### Windows

1. Build MSI and NSIS installers. Source https://v2.tauri.app/distribute/
2. Sign with Azure Trusted Signing or an OV certificate through `signCommand`. Source https://v2.tauri.app/distribute/sign/windows/
3. WebView2 comes with Windows 11. The installer uses the bootstrapper for Windows 10.

### Linux

1. Build AppImage, deb and rpm. Source https://v2.tauri.app/distribute/
2. WebKitGTK needs version 4.1 for Tauri 2. WebRTC support depends on the distribution. Calls default to the browser on Linux.
3. A Flatpak manifest is P2.

### Auto-update

1. Use `tauri-plugin-updater`. Source https://v2.tauri.app/plugin/updater/
2. Generate a minisign key pair. The private key lives in CI secrets. The public key goes into tauri.conf.json.
3. Set `createUpdaterArtifacts` to true. CI uploads `latest.json` and the signed archives to GitHub Releases.
4. The app checks at start and every 6 hours. It asks before it installs. A setting turns checks off.

### CI

- GitHub Actions with `tauri-apps/tauri-action` on macOS, Windows and Ubuntu runners.
- Each pull request runs `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `pnpm check` and `pnpm build`.
- Tags build and publish releases.

## Risks and open questions

### Risks

1. Internal APIs can change without notice. Reactions, read state, flags, presence and mute levels depend on them. The bridge isolates them behind one interface and a setting.
2. Cisco terms. The SDK license is the Cisco General Terms. The team must check that an open source client may bundle it. Loading it at runtime from npm is an option.
3. Device sprawl. mercury.rs registered a new WDM device at every start. Webex may limit devices per user. This is unconfirmed. Code in progress on 2026-12-17 stores the device url in the store, reuses it and deletes the device at logout.
4. Rate limits. Backfill and presence polling can hit HTTP 429. The client retries once today. The backfill worker needs a token bucket.
5. WKWebView media. Camera, microphone and screen share depend on macOS and WebKit versions.
6. Token in the webview and in webview storage. A CSP and DOMPurify reduce the risk. A strict CSP can break the SDK. ACT-04 keeps the token out of storage.
7. Plaintext cache on disk. A stolen laptop exposes messages. SQLCipher is planned as P2.
8. Two people edit shared files. The module split in M0 reduces this.

### Open questions

1. Does the Webex redirect carry the code in the query or in the fragment? The PKCE guide says fragment.
2. Which Mercury event names and payloads carry edits, reactions, typing and acknowledges? The team captures real frames with a debug flag.
3. Does the full SDK store credentials in localStorage by default?
4. Can one WDM device serve both the Rust Mercury socket and the SDK?
5. What is the file size limit per upload, and how many files can one message carry?
6. Does `setSinkId` work in WKWebView for speaker choice?
7. Which settings in the user screenshot are missing from the settings list?
8. Should rustyex ship a project OAuth integration, or should each user register one?

## Implementation roadmap

Each task fits one subagent. Each task owns the files in its list. Two tasks in one milestone never own the same file. A task that needs a change in a file it does not own asks the owner or waits for the next milestone. Migration numbers are reserved per task. A path that ends with a slash means the whole folder.

Rules for every task.

1. Run `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `pnpm check` and `pnpm build` before handing back.
2. Keep demo mode working. Add mock data in the mock file of the area.
3. Add commands to `src-tauri/src/lib.rs` only inside the marked block of the module. These one line edits are the only shared edits allowed.
4. Use pnpm. Never run npm or npx.

### M0 Module split

Status. All M0 tasks are done as of 2026-12-17.

M0 moves code without changing behavior. It runs before all other milestones. T0.1 to T0.6 run in parallel. T0.7 runs after T0.5. The split tasks also create every file that a later task owns. They add empty modules with `mod` lines, the marked blocks in lib.rs, the registry stubs and empty migration files. Later tasks then edit only their own files.

The Rust modules that M0 creates empty or by the split are `crates/webex-api/src/client/people.rs`, `crates/rustyex-core/src/sync/people.rs`, `crates/rustyex-core/src/store/people.rs`, `crates/rustyex-core/src/view/people.rs`, `crates/webex-api/src/model/people.rs`, `crates/rustyex-core/src/sync/live.rs`, `crates/rustyex-core/src/store/messages.rs`, `crates/rustyex-core/src/store/sync_state.rs`, `src-tauri/src/commands/sync.rs`, `crates/webex-api/src/client/memberships.rs`, `crates/webex-api/src/client/rooms.rs`, `crates/rustyex-core/src/store/rooms.rs`, `crates/rustyex-core/src/view/rooms.rs`, `crates/rustyex-core/src/sync/rooms.rs`, `src-tauri/src/commands/rooms.rs`, `crates/webex-api/src/model/rooms.rs`, `crates/webex-api/src/model/memberships.rs`, `crates/rustyex-core/src/store/search.rs`, `crates/rustyex-core/src/store/files.rs`, `crates/rustyex-core/src/sync/backfill.rs`, `crates/rustyex-core/src/view/search.rs`, `src-tauri/src/commands/search.rs`, `src-tauri/src/commands/session.rs`, `crates/rustyex-core/src/store/read.rs`, `src-tauri/src/commands/read.rs`, `crates/rustyex-core/src/sync/events.rs`, `crates/rustyex-core/src/store/reactions.rs`, `crates/rustyex-core/src/view/reactions.rs`, `src-tauri/src/commands/reactions.rs`, `crates/rustyex-core/src/store/saved.rs`, `crates/rustyex-core/src/sync/reminders.rs`, `src-tauri/src/commands/saved.rs`, `crates/rustyex-core/src/store/outbox.rs`, `crates/rustyex-core/src/sync/outbox.rs`, `src-tauri/src/commands/outbox.rs`, `crates/rustyex-core/src/store/drafts.rs`, `src-tauri/src/commands/drafts.rs`, `crates/rustyex-core/src/sync/forward.rs`, `src-tauri/src/commands/forward.rs`, `crates/webex-api/src/client/attachments.rs`, `src-tauri/src/commands/cards.rs`, `crates/webex-api/src/model/messages.rs`, `crates/rustyex-core/src/store/prefs.rs`, `crates/rustyex-core/src/view/prefs.rs`, `src-tauri/src/notify.rs`, `crates/webex-api/src/client/files.rs`, `src-tauri/src/commands/files.rs`, `crates/webex-api/src/client/meetings.rs`, `crates/rustyex-core/src/sync/meetings.rs`, `crates/rustyex-core/src/store/meetings.rs`, `src-tauri/src/commands/meetings.rs`, `crates/rustyex-core/src/view/meetings.rs`, `crates/webex-api/src/model/meetings.rs`, `crates/webex-api/src/client/recordings.rs`, `src-tauri/src/commands/recordings.rs`, `crates/webex-api/src/model/recordings.rs`, `crates/webex-api/src/client/teams.rs`, `crates/rustyex-core/src/store/teams.rs`, `src-tauri/src/commands/teams.rs`, `crates/rustyex-core/src/view/teams.rs` and `crates/webex-api/src/model/teams.rs`.

- T0.1 Split the REST client. Done 2026-12-17.
  - client.rs becomes `client/mod.rs` plus `rooms.rs`, `messages.rs`, `people.rs`, `memberships.rs`, `teams.rs`, `meetings.rs`, `files.rs`, `attachments.rs` and `recordings.rs`. model.rs becomes `model/*.rs` with the same areas.
  - Owns `crates/webex-api/src/client.rs` and `crates/webex-api/src/model.rs`.
- T0.2 Split the store and move migrations to files. Done 2026-12-17.
  - store.rs becomes `store/mod.rs` plus one file per area. Migrations move to `store/migrations/NNNN_name.sql`. Numbers 0101 to 0199 are for M1, 0201 to 0299 for M2 and so on.
  - Owns `crates/rustyex-core/src/store.rs`.
- T0.3 Split the engine and the views. Done 2026-12-17.
  - sync.rs becomes `sync/mod.rs`, `sync/events.rs` for `CoreEvent`, `live.rs`, `rooms.rs`, `messages.rs`, `people.rs` and `meetings.rs`. view.rs becomes `view/*.rs` with one file per area. `RoomPrefs` goes to `view/prefs.rs`.
  - Owns `crates/rustyex-core/src/sync.rs` and `crates/rustyex-core/src/view.rs`.
- T0.4 Split the Tauri commands. Done 2026-12-17.
  - commands.rs becomes `commands/mod.rs` plus one file per area. `mark_read` and `mark_unread` go to `commands/read.rs`. lib.rs gets one marked block per command module.
  - Owns `src-tauri/src/commands.rs` and `src-tauri/src/lib.rs`.
- T0.5 Split the UI contract. Done 2026-12-17.
  - Each file becomes a folder with one file per area and an `index.ts` that re-exports. The areas are session, rooms, messages, read, people, search, files, meetings, events, reactions, saved, drafts, outbox, cards, prefs, teams, recordings and settings.
  - Owns `src/lib/api.ts`, `src/lib/types.ts` and `src/lib/mock.ts`.
- T0.6 Split UI state and add extension points. Done 2026-12-17.
  - state.svelte.ts becomes `src/lib/state/*.svelte.ts`. MessageList gets `src/lib/addons/index.ts` with stub components for reactions, read receipts, cards and outbox rows. The two menus merge into `src/lib/Menu.svelte` with item providers in `src/lib/menus/space.ts` and `src/lib/menus/person.ts`. It also adds `src/lib/views/index.ts`, a registry for rail views, tabs and dialogs. NavRail, MeetingsView and App.svelte read it. It holds stubs for Saved, Calling, Team page, Recordings tab, Forward dialog, Availability menu, Shortcut sheet and the pre-join sheet.
  - Owns `src/lib/state.svelte.ts`, `src/lib/MessageList.svelte`, `src/lib/ContextMenu.svelte` and `src/lib/PersonMenu.svelte`.
- T0.7 Test tooling. Done 2026-12-17.
  - Adds vitest, `adaptivecards` and `@webex/internal-plugin-flag` with `pnpm add`, and a CI workflow with the four checks. Later tasks do not add packages.
  - Owns `package.json`, `vite.config.ts` and `.github/workflows/ci.yml`.

### M1 P0 features

Status. All M1 tasks are done as of 2026-12-17. The integration pass wired the open ends between them.

T1.0 runs first. The other M1 tasks then run in parallel.

- T1.0 One SDK instance for calls and the bridge. Done 2026-12-17.
  - calls/sdk.ts loads the full `webex` entry, which includes `plugin-meetings`. It exports the instance for the bridge. This avoids a second SDK registration. It also limits the SDK storage adapter to the device entry for ACT-04, and adds a token update hook for the OAuth refresh of T1.8.
  - Owns `src/lib/calls/sdk.ts` and `src/lib/bridge/sdk.ts`.
- T1.1 The unread line and the jump pill, the UI part of S01. Done 2026-12-17.
  - Grouping across days landed in the code on 2026-12-17.
  - Owns `src/lib/MessageList.svelte` and `src/lib/timeline.ts`.
- T1.2 Directory search, S05. Done 2026-12-17.
  - Owns `crates/webex-api/src/client/people.rs`, `crates/rustyex-core/src/sync/people.rs`, `crates/rustyex-core/src/store/people.rs`, `crates/rustyex-core/src/view/people.rs`, `crates/rustyex-core/src/store/migrations/0101`, `src/lib/peopleSearch.svelte.ts`, `src/lib/api/people.ts`, `src/lib/types/people.ts`, `src/lib/mock/people.ts`, `crates/webex-api/src/model/people.rs` and `src/lib/state/people.svelte.ts`.
- T1.3 Cache consistency, S02. Done 2026-12-17.
  - Device reuse is in progress in the code on 2026-12-17. T1.3 checks it and adds tests.
  - Owns `crates/webex-api/src/mercury.rs`, `crates/webex-api/src/events.rs`, `crates/webex-api/tests/fixtures/`, `crates/rustyex-core/src/sync/live.rs`, `crates/rustyex-core/src/store/messages.rs`, `crates/rustyex-core/src/store/sync_state.rs`, `crates/rustyex-core/src/store/migrations/0102` and `src-tauri/src/commands/sync.rs`.
- T1.4 Menu parity, S03. Done 2026-12-17.
  - Owns `src/lib/menus/`, `src/lib/Menu.svelte`, `src/lib/PeopleTab.svelte`, `crates/webex-api/src/client/memberships.rs`, `crates/webex-api/src/client/rooms.rs`, `crates/rustyex-core/src/store/rooms.rs`, `crates/rustyex-core/src/view/rooms.rs`, `crates/rustyex-core/src/sync/rooms.rs`, `src-tauri/src/commands/rooms.rs`, `crates/rustyex-core/src/store/migrations/0103`, `src/lib/api/rooms.ts`, `src/lib/types/rooms.ts`, `src/lib/mock/rooms.ts`, `crates/webex-api/src/model/rooms.rs`, `crates/webex-api/src/model/memberships.rs` and `src/lib/state/rooms.svelte.ts`.
- T1.5 Device choice and call fallbacks, S04. Done 2026-12-17.
  - It also adds the settings keys `fontSize` and `zoom` for T1.7. It changes stream creation through a small API that T1.0 adds to calls/sdk.ts.
  - Owns `src/lib/calls/CallView.svelte`, `src/lib/calls/service.svelte.ts`, `src/lib/calls/PreJoin.svelte`, `src/lib/calls/mock.ts`, `src/lib/calls/errors.ts`, `crates/rustyex-core/src/settings.rs`, `src/lib/api/settings.ts`, `src/lib/types/settings.ts` and `src/lib/mock/settings.ts`.
- T1.6 Full history search and backfill, S06. Done 2026-12-17.
  - Migration 0104 adds a column to the table that 0102 creates.
  - Owns `crates/rustyex-core/src/store/search.rs`, `crates/rustyex-core/src/store/files.rs`, `crates/rustyex-core/src/sync/backfill.rs`, `crates/rustyex-core/src/view/search.rs`, `src-tauri/src/commands/search.rs`, `src/lib/SearchPanel.svelte`, `crates/rustyex-core/src/store/migrations/0104`, `src/lib/api/search.ts`, `src/lib/types/search.ts` and `src/lib/mock/search.ts`.
- T1.7 Keyboard and text size, S07. Done 2026-12-17.
  - Owns `src/App.svelte`, `src/lib/keymap.ts`, `src/lib/ShortcutSheet.svelte`, `src/lib/SettingsDialog.svelte` and `src/styles/theme.css`.
- T1.8 OAuth login and token storage, S08. Done 2026-12-17.
  - Owns `crates/rustyex-core/src/auth.rs`, `src-tauri/src/commands/session.rs`, `src/lib/Login.svelte`, `src-tauri/Cargo.toml`, `src/lib/api/session.ts`, `src/lib/types/session.ts` and `src/lib/mock/session.ts`.
- T1.9 Bridge read state, S01. Done 2026-12-17.
  - Owns `src/lib/bridge/index.ts`, `src/lib/bridge/read.ts`, `src/lib/bridge/mock.ts`, `crates/rustyex-core/src/store/read.rs`, `src-tauri/src/commands/read.rs`, `crates/rustyex-core/src/sync/events.rs`, `crates/rustyex-core/src/store/migrations/0105`, `src/lib/api/read.ts`, `src/lib/types/read.ts`, `src/lib/mock/read.ts`, `src/lib/types/events.ts` and `src/lib/state/read.svelte.ts`.
- T1.10 CSP and the token boundary. Done 2026-12-17.
  - Owns `src-tauri/tauri.conf.json` and `src-tauri/capabilities/default.json`.

### M2 Messaging P1

T2.3 runs before T2.4. The other M2 tasks run in parallel.

- T2.1 Reactions and read receipts, S09. Done 2026-12-17.
  - Owns `src/lib/bridge/reactions.ts`, `src/lib/addons/Reactions.svelte`, `src/lib/addons/SeenBy.svelte`, `crates/rustyex-core/src/store/reactions.rs`, `crates/rustyex-core/src/view/reactions.rs`, `src-tauri/src/commands/reactions.rs`, `crates/rustyex-core/src/store/migrations/0201`, `src/lib/api/reactions.ts`, `src/lib/types/reactions.ts`, `src/lib/mock/reactions.ts` and `src/lib/state/reactions.svelte.ts`.
- T2.2 Flags, reminders and the Saved view, S10. Done 2026-12-17.
  - Owns `src/lib/SavedView.svelte`, `src/lib/bridge/flags.ts`, `crates/rustyex-core/src/store/saved.rs`, `crates/rustyex-core/src/sync/reminders.rs`, `src-tauri/src/commands/saved.rs`, `crates/rustyex-core/src/store/migrations/0202`, `src/lib/api/saved.ts`, `src/lib/types/saved.ts`, `src/lib/mock/saved.ts` and `src/lib/state/saved.svelte.ts`.
- T2.3 Outbox, scheduled send and offline queue, part of S11. Done 2026-12-17.
  - Owns `crates/rustyex-core/src/store/outbox.rs`, `crates/rustyex-core/src/sync/outbox.rs`, `src-tauri/src/commands/outbox.rs`, `src/lib/addons/OutboxRow.svelte`, `crates/rustyex-core/src/store/migrations/0203`, `src/lib/api/outbox.ts`, `src/lib/types/outbox.ts`, `src/lib/mock/outbox.ts` and `src/lib/state/outbox.svelte.ts`.
- T2.4 Drafts, toolbar and multi file send, the rest of S11. Done 2026-12-17.
  - It adds the Send later menu that calls the outbox API of T2.3.
  - Owns `src/lib/Composer.svelte`, `src/lib/Sidebar.svelte`, `crates/rustyex-core/src/store/drafts.rs`, `src-tauri/src/commands/drafts.rs`, `crates/rustyex-core/src/store/migrations/0206`, `src/lib/api/drafts.ts`, `src/lib/types/drafts.ts`, `src/lib/mock/drafts.ts` and `src/lib/state/drafts.svelte.ts`.
- T2.5 Forward, S12. Done 2026-12-17.
  - Owns `src/lib/ForwardDialog.svelte`, `crates/rustyex-core/src/sync/forward.rs` and `src-tauri/src/commands/forward.rs`.
- T2.6 Adaptive cards, S13. Done 2026-12-17.
  - The renderer package comes from T0.7.
  - Owns `src/lib/addons/Cards.svelte`, `crates/webex-api/src/client/attachments.rs`, `crates/rustyex-core/src/store/messages.rs`, `src-tauri/src/commands/cards.rs`, `crates/rustyex-core/src/store/migrations/0204`, `src/lib/api/cards.ts`, `src/lib/types/cards.ts`, `src/lib/mock/cards.ts` and `crates/webex-api/src/model/messages.rs`.
- T2.7 Favorites and notification levels, S15. Done 2026-12-17.
  - Owns `crates/rustyex-core/src/store/prefs.rs`, `crates/rustyex-core/src/view/prefs.rs`, `src/lib/bridge/prefs.ts`, `src-tauri/src/notify.rs`, `crates/rustyex-core/src/store/migrations/0205`, `src/lib/api/prefs.ts`, `src/lib/types/prefs.ts`, `src/lib/mock/prefs.ts` and `src/lib/state/prefs.svelte.ts`.
- T2.8 Files tab and scanning, S16. Done 2026-12-17.
  - Owns `src/lib/FilesTab.svelte`, `crates/webex-api/src/client/files.rs`, `src/lib/api/files.ts`, `src/lib/types/files.ts`, `src/lib/mock/files.ts` and `src-tauri/src/commands/files.rs`.

### M3 Meetings, calling and presence

All M3 tasks run in parallel.

- T3.1 Schedule and manage meetings, S17. Done 2026-12-17.
  - Owns `src/lib/MeetingsView.svelte`, `src/lib/MeetingForm.svelte`, `crates/webex-api/src/client/meetings.rs`, `crates/rustyex-core/src/sync/meetings.rs`, `crates/rustyex-core/src/store/meetings.rs`, `crates/rustyex-core/src/store/migrations/0301`, `src/lib/api/meetings.ts`, `src/lib/types/meetings.ts`, `src/lib/mock/meetings.ts`, `src-tauri/src/commands/meetings.rs`, `crates/rustyex-core/src/view/meetings.rs`, `crates/webex-api/src/model/meetings.rs` and `src/lib/state/meetings.svelte.ts`.
- T3.2 Host controls and gallery, S18. Done 2026-12-17.
  - Owns `src/lib/calls/CallView.svelte`, `src/lib/calls/VideoTile.svelte`, `src/lib/calls/model.ts`, `src/lib/calls/sdk.ts` and `src/lib/calls/mock.ts`.
- T3.3 Recordings, S19. Done 2026-12-17.
  - Owns `src/lib/RecordingsTab.svelte`, `crates/webex-api/src/client/recordings.rs`, `src-tauri/src/commands/recordings.rs`, `src/lib/api/recordings.ts`, `src/lib/types/recordings.ts`, `src/lib/mock/recordings.ts` and `crates/webex-api/src/model/recordings.rs`.
- T3.4 Webex Calling, S20. Done 2026-12-17.
  - Owns `src/lib/calling/`.
- T3.5 Presence, S21. Done 2026-12-17.
  - Owns `src/lib/bridge/presence.ts`, `src/lib/state/presence.svelte.ts` and `src/lib/AvailabilityMenu.svelte`.
- T3.6 Notification click, S22. Done 2026-12-17.
  - Owns `src-tauri/src/notify.rs`, `crates/rustyex-core/src/sync/events.rs` and `src/lib/types/events.ts`.

### M4 Spaces and live events

All M4 tasks run in parallel.

- T4.1 Teams, S14.
  - Owns `src/lib/TeamPage.svelte`, `crates/webex-api/src/client/teams.rs`, `crates/rustyex-core/src/store/teams.rs`, `crates/rustyex-core/src/store/migrations/0401`, `src/lib/api/teams.ts`, `src/lib/types/teams.ts`, `src/lib/mock/teams.ts`, `src-tauri/src/commands/teams.rs`, `crates/rustyex-core/src/view/teams.rs`, `crates/webex-api/src/model/teams.rs` and `src/lib/state/teams.svelte.ts`.
- T4.2 One Mercury connection.
  - Research first, then move live events to one device.
  - Owns `crates/webex-api/src/mercury.rs` and `crates/rustyex-core/src/sync/live.rs`.
- T4.3 Split view and pop out windows.
  - Owns `src/App.svelte` and `src/lib/SplitPane.svelte`.
- T4.4 Settings parity with the settings section.
  - Owns `src/lib/SettingsDialog.svelte`, `crates/rustyex-core/src/settings.rs`, `src/lib/api/settings.ts`, `src/lib/types/settings.ts` and `src/lib/mock/settings.ts`.

### M5 Release

All M5 tasks run in parallel.

- T5.1 macOS signing, notarization and entitlements.
  - Owns `src-tauri/entitlements.plist`, `src-tauri/Info.plist` and `.github/workflows/release.yml`.
- T5.2 Updater.
  - Owns `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src/lib/Updater.svelte`.
- T5.3 Windows and Linux builds.
  - Owns `src-tauri/tauri.windows.conf.json` and `src-tauri/tauri.linux.conf.json`.

### M6 P2 and rustyex extras

Tasks in M6 follow the P2 entries of the matrix and the list of features that Webex lacks. The team sizes them when M5 ships.

## Open work by priority

The list holds every open P0 and P1 entry of the matrix. Highest first.

### P0

- ACT-02 Log in with OAuth and refresh the token
  - State is partial. The flow works. Add a client id field to the settings and to the login view.
- MTG-02 Join a meeting in rustyex
  - State is partial. Add clear fallbacks for media failures and one video per person.
- SRC-01 Search messages
  - State is partial. Search covers cached and backfilled messages only.
- ACC-01 Keyboard navigation and shortcuts
  - State is partial. Add back and forward keys and custom chords.

### P1

- MTG-24 Record and transcribe a meeting only on a button press, with a consent box
  - State is missing. Needs MTG-23, a capture path for call audio and the consent box.
- MTG-23 Local meeting transcription
  - State is partial. Write the model, session and markdown modules. Then add Tauri commands and a view.
- CAL-03 Phone calls with Webex Calling and a dial pad
  - State is partial. Write the real backend in `calling/sdk.ts`. Then the `calling` rail view can switch on.
- CAL-04 Call history
  - State is partial. Needs the same real backend as CAL-03.
- SPC-11 Teams and team spaces
  - State is partial. Build the team page and the `teams.rs` files. Then switch on the `team` rail view.
- MTG-11 Gallery with one video per person
  - State is partial. Verify the SDK option names. Then switch on `rustyex.multistream` by default.
- FIL-05 Files tab with all files of a space
  - State is partial. Page back through old files when the tab opens.
- ACC-02 Screen reader support
  - State is partial. Test with VoiceOver and fix the gaps.
- SPC-18 Notification level per space synced with Webex
  - State is partial. Find the conversation of a space so the level syncs.
- SPC-16 Favorites synced with Webex
  - State is partial. Find the write call for favorites.
- SPC-17 Custom sections synced with Webex
  - State is partial. No known API syncs sections. Keep local folders.


## Design review findings

A review against the Apple design rules, translated to CSS for the web view. Open findings stay here until fixed.

Fixed in this pass:

- The global focus ring set a 4 px radius and reshaped round controls on focus. The ring now follows the element and sits 2 px off.
- Buttons, icon buttons and rail items had no press feedback. They now scale on press with a short ease-out and a soft release curve. The token is --ease-out.
- Small targets. The message actions button is 24 px, small buttons have a 24 px minimum height.
- Fractional font sizes 9, 10.5, 11.5, 12.5 and 13.5 px snapped to the whole sizes 10, 11, 12 and 13 px.
- Off grid values in the rail tooltip, the menu and the palette rows moved to the 4 px scale.
- The top bar search field is a soft filled rectangle with an 8 px radius. New message is an icon button.
- The sidebar header leaves room for the macOS window buttons. The connection dot stays hidden for the first 8 seconds.

Open findings:

1. Done. The reduced motion rule turns off all animation. Apple asks for short cross-fades instead, and color changes that help understanding should stay. The pop keyframe needs an opacity-only version. Fix: under reduced motion the pop keyframe fades only, transitions keep opacity and color properties, and the file viewer fades in place of the scale. Pulsing dots and the ring of an incoming call stop. Spinners turn slower.
2. Menus, popovers and the pop keyframe use fixed duration animations. They cannot retarget from the current value. Only the sliding pill and the dialog use the soft curve.
3. The body size is 14 px and the font stack starts with Inter. Apple uses SF Pro at 13 px on the Mac. Inter is not bundled, so the stack falls back by machine.
4. Done. About 40 places still use 10 or 11 px text. This is the SF Pro floor, and some of it is secondary text with low contrast. Fix: text is at least 12 px. Badges and counters stay at 11 px. The 10 px badges moved to 11 px. The initials in the small team icon scale with the icon and count as an icon.
5. Done. The availability menu has 17 items. Group it into submenus. Fix: Do not disturb and Away open a submenu with the six durations in place of the list. A Back row returns. The arrow keys right and left open and close it. The top level has 10 items with Settings and Log out.
6. Done. Targets such as the Send later part of the split button are 22 px wide. The resizer is 8 px wide. Extend their hit areas with a pseudo-element. Fix: Send later is 24 px wide. Seen by, Pause indexing in search, the text size slider and the small checkbox rows are 24 px high. The resizer keeps its 8 px box and a pseudo-element makes the hit area 24 px wide. It reaches 2 px into the room list and 10 px into the content, so most of the list scrollbar stays free. It overlaps the message avatars by 2 px. Person names in message headers get a 24 px high hit area from a pseudo-element. Links inside message and help text stay at the line height.
7. Done. Native select controls keep the platform look in the dark theme and do not match the glass inputs. Fix: select stays a native element and drops the platform look. It has the border, fill and radius of the inputs and a chevron in the muted text color, so it follows both themes.
8. Rendering in WKWebView is not verified. The screenshots come from headless Chrome.
