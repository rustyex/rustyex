# SDK features and REST alternatives

This file lists the features of rustyex that need the Webex JS SDK instance. It checks which of them the Rust backend can rebuild with documented Webex APIs. It is an analysis. No code changed.

## Method and limits

1. We read the bridge in src/lib/bridge, the state modules in src/lib/state and the call adapter in src/lib/calls/sdk.ts.
2. We read crates/webex-api/src/mercury.rs and events.rs. We did not connect to Mercury.
3. We read the public docs. The pages on developer.webex.com render with JavaScript, so the fetch tool returned only page titles. We confirmed the People API fields status and lastActivity through the source of the public wxc_sdk client. All other REST statements come from our knowledge of the API and need a check in the live docs before work starts. They carry the mark "check".
4. We called no Webex API.

## Features that use the SDK instance

The default build has no SDK. Every call to getSdk() in src/lib/bridge/sdk.ts then fails with SdkMissingError. Each feature falls back to local data.

| Feature | SDK path used today | Public REST or websocket alternative | What the alternative cannot do | Effort (hours) | Legal note |
|---|---|---|---|---|---|
| Reactions, read and write | sdk.internal.conversation.addReaction, deleteReaction, getReactionSummaryByParentId. Needs the conversation object and its encryption key (kms). Live updates through sdk.internal.mercury event conversation.activity. | None. The public Messages API has no reactions endpoint (check). Mercury already delivers the activity verbs. The Rust client does not map reaction activities yet. | Reading a reaction needs the internal conversation service and its key exchange. Public REST cannot add or remove one. Mercury only tells that a reaction happened. | 40 to 60 for a Rust client of the internal conversation service. 4 for the Mercury mapping alone. | Internal, undocumented service. Not a documented API. Treat as a risk. |
| Read markers sync, pull | sdk.memberships.listWithReadStatus gives lastSeenId and lastSeenDate for me. | Memberships REST has no lastSeenId or lastSeenDate (check). Mercury "acknowledge" activities already map to ReadMarkerMoved. | Mercury shows only new acknowledgements. It gives no state from before the connection. The first sync after start has no source. | 6 to catch acknowledge events for my own user and store them. 20 or more for a full pull through the internal conversation service. | Mercury is the device websocket of the SDK, not a documented public API. The conversation read state is internal. |
| Read markers sync, push | sdk.memberships.updateLastSeen. This sends an acknowledge activity. | None in public REST. The internal conversation service takes an acknowledge activity. | Needs the conversation service and its activity format. | 12 to 20 with the internal service. | Internal. Not a documented API. |
| Seen by (read receipts of others) | sdk.memberships.listWithReadStatus for every member. | Live only through Mercury acknowledge events, which the Rust code maps to ReadMarkerMoved with actor_uuid. | No history. A receipt from before the start is unknown. | 6 for a local store filled from events. | Mercury only. Not documented. |
| Flags (saved messages) | sdk.internal.flag.create, delete, list. They use the conversation service flag endpoints. | None in public REST (check). The Rust code could call the same flag endpoints with the user token. | The endpoint paths and bodies are internal. The SDK builds the activity urls from the conversation service url. | 10 to 16 to port the three calls to Rust. | Internal, undocumented. Not a documented API. |
| Notification levels pushed to Webex | sdk.internal.conversation.muteMessages, unmuteMessages, muteMentions, unmuteMentions. | None in public REST. Memberships REST has isRoomHidden and isModerator only (check). The local level keeps working. | No public mute flag exists. | 10 to 16 for the internal service calls. | Internal, undocumented. Not a documented API. |
| Live presence of others | sdk.internal.presence.subscribe and event apheleia.subscription_update on Mercury. The service is apheleia. | People API field status gives active, inactive, call, meeting, presenting, DoNotDisturb, OutOfOffice, pending and unknown. Field lastActivity gives the time. rustyex already polls it. There is no webhook for presence (check). | Polling only. People list by id list omits status and lastActivity, so each person needs one detail request or a list by email or name. The fields are hidden for people outside the org and for users who turned status sharing off. The rate limit caps the number of tracked people. | 4 to tune the poll, 2 for batching by visible rooms. 12 to 20 to port apheleia subscribe to Rust for push updates. | The People API path is documented. The apheleia path is internal. |
| Set own status | sdk.internal.presence.setStatus(type, ttl). | None. The People API is read only for status (check). | A user cannot set Do Not Disturb or away through public REST. rustyex can only follow the status the user sets in another client. | 8 to 12 for the apheleia call in Rust. | Internal, undocumented. Not a documented API. |
| In-app calls, media, backgrounds and transcript | webex.meetings.register, create, mediaHelpers in src/lib/calls/sdk.ts. | The Meetings REST API schedules, lists and returns join links. It cannot carry media. Calls stay on "Join in Webex". | No public API gives media for a third-party client. A Rust client would have to implement Locus and the media stack. | Not rebuildable. 300 or more hours with high risk. | The SDK is Cisco code under the Cisco terms. See LICENSING.md. |

## Other users of the SDK instance

1. src/lib/calls/service.svelte.ts reads sdk.currentWebex() for the meeting list and call events.
2. src/lib/sdkProbe.ts starts the SDK with a fake token for a self test.
3. src/lib/calls/background/effect.ts uses the SDK video effect for backgrounds.
4. src/lib/state/saved.svelte.ts, prefs.svelte.ts, reactions.svelte.ts, read.svelte.ts and presence.svelte.ts call getSdk() and nothing else.

No other feature depends on the SDK. Messages, rooms, memberships, people, files, teams, recordings and meetings scheduling use crates/webex-api.

## What Mercury gives without the SDK

mercury.rs registers a device, sends the authorization message and receives conversation.activity events. Today map_message handles these verbs.

1. post and share become MessageCreated.
2. delete becomes MessageDeleted.
3. acknowledge becomes ReadMarkerMoved with actor_uuid.
4. update on a message becomes MessageUpdated.
5. add, leave, create, update on rooms and similar verbs become RoomUpdated.

The code ignores all other event types. Presence events come from the apheleia service, not from conversation.activity. They need a separate subscribe call before Mercury sends them. Reaction activities arrive as conversation.activity with an object of type reaction2. The mapper does not read them yet.

Two cautions apply. The activity shapes for acknowledge and update are marked unconfirmed in the code. Mercury is the websocket of the SDK. It has no public documentation, so it is not a documented API even though the Rust code already uses it.

## Legal reading

Documented means the endpoint is in the public docs on developer.webex.com. Three groups follow.

1. Documented: People status and lastActivity, Messages, Rooms, Memberships, Meetings.
2. Not documented, used already: the Mercury websocket and the WDM device registration.
3. Not documented, not used yet: the internal conversation service, flag service and apheleia. A port to Rust would call these with the user token and copy the SDK behavior. This needs a legal review against the Webex developer terms before work starts. See PRIOR-ART-LEGAL.md.

## Recommended order of work

1. Presence polling. Tune the existing People API poll and batch it by visible rooms. It uses a documented API and gives most of the value of live presence. About 6 hours.
2. Read receipts from Mercury. Store acknowledge events for my own user and for others. Confirm the activity shape with a real frame first. About 6 hours. This gives live "seen by" and read state for events after the start.
3. Reaction events from Mercury. Map reaction2 activities to a room refresh event. About 4 hours. Display needs step 6.
4. Legal review of the internal services. Decide whether to call the conversation service, flags and apheleia from Rust. Block steps 5 to 7 until the review ends.
5. Flags and notification levels in Rust. Smallest internal surface, about 20 to 30 hours together.
6. Reactions and read state push through the conversation service. About 50 to 80 hours with the key exchange.
7. Set own status and push presence through apheleia. About 20 to 30 hours.
8. Keep in-app calls behind the optional SDK build.
