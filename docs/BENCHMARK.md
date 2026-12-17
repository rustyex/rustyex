# Benchmark: rustyex and the official Webex app

Measured on 2026-12-17 on one Mac with macOS 26.5.2, an Apple M4 and 16 GB RAM.

| Metric | rustyex 0.1, optimized build | Webex 46.12.0.36362 |
|---|---|---|
| App size on disk | 46 MB | 635 MB |
| Memory footprint at idle | 268 MB | 223 MB |
| CPU at idle, 30 s average | 0.0 % | 0.8 % |

## Method

1. Both apps ran side by side with the same Webex account. The messaging view was open. No call was active.
2. App size is `du -sh` of the app bundle.
3. Memory is the macOS `footprint` summary of all processes of the app. For rustyex this includes its WebKit content, GPU and network processes. For Webex it includes Webex, WebexHelper and one WebKit network process.
4. CPU is the average of six `top` samples, 5 s apart, after 2 minutes of idle.

## Limits

- One machine and one account. The numbers are a snapshot, not a test suite.
- Webex had run for hours. rustyex had run for 3 minutes.
- Webex can start more helper processes during calls. Calls were not measured.
- rustyex was built without the Webex SDK. With the SDK the bundle and memory grow.
