# Performance with a large account

Measured on 2026-12-18 on one Mac with Apple silicon, in Chrome at 1440 by 900 pixels. The tables come from production builds of the web UI. Each build ran under `vite preview` with the large demo account.

## The large demo account

Open the app with `?demo&large=1`. The flag adds these to the normal demo data.

- 300 people in the directory.
- 2000 spaces. One in six is a direct space. About half of the group spaces belong to one of 60 teams. A few sit in four folders.
- The space Large history with 50000 messages.

`src/lib/mock/largeData.ts` makes the data and `src/lib/mock/large.ts` adds it to the demo. The generators use a fixed seed, so every load has the same data.

## Method

1. Build the UI with `pnpm exec vite build --outDir <dir>` and serve it with `pnpm exec vite preview --outDir <dir>`.
2. Open `?demo&large=1` in a new isolated Chrome page through the Chrome DevTools MCP server.
3. Wait 5 seconds, then run `scripts/perf-large.js` in the page. It reads the page load from the buffered performance entries and then plays the steps below.
4. Record a DevTools performance trace of the page load and of the first open of Large history. The traces show where the time goes.

The script measures these steps.

| Step | What the script does |
|---|---|
| First render | Reads first contentful paint, largest contentful paint and the long animation frames of the first 6 seconds. |
| Room list scroll | Scrolls the room list by 120 px in each of 150 frames, then jumps to the end and back. |
| Switch spaces | Clicks 8 spaces one after the other and waits until their messages show. |
| Open the large space | Filters the room list to Large history and clicks it. |
| Load older messages | Scrolls Large history to the top 40 times. Each time loads one page of 30 messages. |
| Message list scroll | Scrolls the long message list by 150 px in each of 120 frames. |
| Typing | Types 41 characters into the composer, one per frame. |
| Search | Opens the search panel and types "latency". |

A long frame is a long animation frame entry of the browser. It is a frame that took more than 50 ms.

Some numbers include fixed delays of the demo mock. A space switch waits 120 ms for the messages. An older page waits 300 ms. Search waits 250 ms for the typing to stop and then 200 ms for the mock. A frame takes at least 16.7 ms, so a time per key of about 17 ms means no measurable cost.

## Results

### First render

Three loads of each build. The small account is the normal demo with 16 spaces.

| Metric | Large, before | Large, after | Small, before | Small, after |
|---|---|---|---|---|
| Longest frame | 539 to 557 ms | 87 to 91 ms | 0 ms | 0 to 54 ms |
| All long frames | 624 to 646 ms | 87 to 141 ms | 0 ms | 0 to 54 ms |
| Largest contentful paint | 1600 to 1676 ms | 1124 to 1148 ms | 1036 to 1104 ms | 1048 to 1064 ms |
| Main thread busy until | 1163 to 1269 ms | 553 to 705 ms | 0 ms | 0 to 626 ms |
| Room rows in the DOM | 2017 | 21 | 16 | 16 |
| Elements in the DOM | 31293 to 31337 | 3686 | 3619 | 3641 |

The small account had no long frame before. After the change, one of three loads had one frame of 54 ms. The room list now measures its rows once after the first render, and this pass probably caused that frame.

### Interaction

| Step | Metric | Before | After |
|---|---|---|---|
| Room list scroll | Average frame, longest frame | 16.6 ms, 19.2 ms | 16.6 ms, 20.3 ms |
| Room list jump to the end and back | Time | 42 ms | 39 ms |
| Switch spaces | Click to next frame, average and p95 | 28 ms, 41.3 ms | 16.4 ms, 31.3 ms |
| Switch spaces | Click to messages, average and p95 | 175.1 ms, 261.4 ms | 159.1 ms, 180.1 ms |
| Switch spaces | Long frames of 8 switches, total and longest | 310 ms, 105 ms | 0 ms, 0 ms |
| Open the large space | Click to messages | 2321 ms | 240 ms |
| Open the large space | Longest frame | 1434 ms | 93 ms |
| Load older messages | Messages after the step | 550, stopped by the 60 s limit | 1270, all 40 pages |
| Load older messages | Time | 60.3 s | 16.0 s, of which 12 s is mock delay |
| Load older messages | Long frames, total and longest | 49.3 s, 5467 ms | 2.1 s, 99 ms |
| Message list scroll | Average frame, longest frame | 68.9 ms, 6284.3 ms | 17.4 ms, 80.6 ms |
| Typing | Time per key, average and p95 | 16.6 ms, 19 ms | 16.8 ms, 19.3 ms |
| Search | Last key to results | 499 ms | 496 ms |
| Search | Long frames | 0 ms | 0 ms |

Room list scroll, typing and search had no problem before the changes. Their numbers stay at the frame rate and at the fixed mock delays.

## Problems and fixes

1. Reaction pills searched the whole reaction list of a space for each message. `reactionsOf` filtered the list through the deep state proxy, so each message also depended on every pill of the space. Large history has about 25000 pills, so the first open took more than 2 s and each older page took seconds. `reactionsOf` now reads a map from message id to pills. The map is built once for each new list and outside the dependency tracking. See `src/lib/state/reactionIndex.ts`.
2. The room list rendered all 2000 rows. The first render had a frame of about 547 ms and 31000 elements. The list now renders only the items near the visible part, with 600 px of extra rows above and below. Two spacers keep the full scroll height. Each kind of item has one height, and the rendered items measure it, so density and text size need no constants. A change of density, text size or zoom measures again and keeps the top item in place. See `src/lib/state/roomWindow.ts`. A space switch no longer re-renders 2000 rows, so its long frames are gone.
3. The local rules looked up the notification level of each space with a search through the space list. With 2000 spaces this took about 180 ms at start in a trace of the dev server. Its cost in the production build was not measured on its own. The rules now read the level from the space they already have.
4. `buildSections` copied a group array for each room that it added. It now appends to the array.
5. The demo mock of `reactionsFor` searched its output list for each reaction. It now uses a map. This fix is for demo mode only.

## Not changed

- The message list renders every loaded message. After 40 older pages it holds 1270 messages and about 54000 elements. A page costs about 50 ms of long frames, and scrolling stays near the frame rate, so windowing of the message list is not worth the risk to its scroll anchoring yet.
- A focused room row that scrolls more than 600 px out of view leaves the DOM, and the focus goes back to the page.
- The tooltip of a reaction pill looks up names in the loaded messages of the space. It costs little now, but it grows with the number of loaded messages.
- Search in demo mode runs through all 56000 mock messages. The app searches the SQLite full text index in Rust, which this page does not measure.
- The numbers cover the web UI in Chrome. The app runs in WebKit on macOS and Linux and in WebView2 on Windows. They were not measured.
