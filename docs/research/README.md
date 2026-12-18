# Feature research summary

This file merges three research files from 2026-12-17. The sources are in [webex-pain-points.md](webex-pain-points.md), [client-ideas.md](client-ideas.md) and [macos-integration.md](macos-integration.md).

## Already in rustyex

The research files list some ideas that rustyex already has. These are search operators like from:, in: and has:, mark as unread, next unread space with Cmd+Shift+A, and Quick Look for attachments.

## Ranked list

| Rank | Idea | Value | Effort | Needs |
|---|---|---|---|---|
| 1 | Launch at login, and keep running in the menu bar after the window closes | High | Low | Tauri autostart plugin, window close handler |
| 2 | One click repair of local data that rebuilds search and recounts unread | High | Low | local code |
| 3 | VIP people who get through quiet hours and have their own filter | Medium | Low | local code |
| 4 | Sort options for the room list | Medium | Low | local code |
| 5 | rustyex:// link scheme for open, compose and join, for Raycast, Alfred and Shortcuts | Medium | Low | Tauri deep link plugin |
| 6 | Time sensitive and grouped notifications with avatars | High | Low to medium | objc2 in the notification bridge |
| 7 | Keyboard triage in the inbox with J, K, E, H and R | High | Medium | local code |
| 8 | Archive a space until new activity, and a low priority state | High | Medium | local code |
| 9 | Notification sounds per space | Medium | Low to medium | local code |
| 10 | Composer snippets with date and clipboard placeholders | Medium | Low | local code |
| 11 | Remind me if nobody replies, and an Unanswered filter | Medium | Medium | local code |
| 12 | Focus mode that limits the list, badge and notifications to chosen folders and VIPs | Medium | Medium | local code |
| 13 | Window vibrancy and the system accent color | Medium | Low | Tauri window effects |
| 14 | Drag files out of rustyex | Medium | Low | tauri-plugin-drag |
| 15 | Session health notice and background token refresh | Medium | Low to medium | Webex REST |
| 16 | Accessibility pass with VoiceOver, done except the VoiceOver test | High | Medium | local code |
| 17 | Pop out a space into its own window | Medium | Medium | local code |
| 18 | Spotlight search for spaces and people, done | Medium | Medium | objc2 |

## Not recommended now

Widgets, App Intents and Focus filters need a Swift target. Handoff, Siri, the Touch Bar and native window tabs have little use in a chat client.

## Limits

Reddit, the Cisco community and G2 blocked the fetch tool. Much Webex evidence is from 2020 to 2022. Apple developer pages returned only titles, so Apple facts are marked "check" in macos-integration.md.
