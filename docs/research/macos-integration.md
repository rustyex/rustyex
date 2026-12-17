# macOS integration research

This file lists macOS platform features that rustyex could add to feel like a native Mac app. It was written on 2026-12-17. No Webex API was called, no keychain was read and no code changed.

## Method and limits

1. We read README.md, CHANGELOG.md and docs/FEATURE-GAPS.md. We skipped every feature they list as done, including the menu bar item, the global shortcut, quiet hours, inline reply from a notification, the dock badge, calendar access and the custom top bar.
2. We grepped src and src-tauri for signs of each idea. Where we found none, the idea is listed.
3. The Apple developer pages render with JavaScript. The fetch tool returned only page titles for most of them. Apple facts therefore come from prior knowledge and carry the mark "check". Confirm them on the cited page before work starts.
4. The Tauri pages fetched fine. Tauri statements come from those pages.
5. "How often people ask" is our estimate from comparable apps such as Slack, Teams and Zoom. No public survey exists for most rows. The column says so when a source backs it.

## Terms

| Term | Meaning |
|---|---|
| Tauri | Tauri 2 offers it in core or in an official plugin. |
| objc2 | It needs a Rust bridge to AppKit or another framework. src-tauri already uses objc2, objc2-foundation, objc2-event-kit and objc2-user-notifications. |
| Swift target | It needs an app extension or Swift code that Xcode compiles. Tauri has no support, so the bundle needs a post build step. |
| local only | rustyex needs no Webex call. |
| REST | A public Webex REST endpoint covers the Webex part. |
| SDK | It needs the Webex JS SDK. |
| local model | It uses the Qwen3 or Parakeet runtime rustyex already ships. |

## What rustyex has and what it lacks

The app has a tray item, a global shortcut, a dock badge, a calendar bridge, a reply action in notifications and a hidden title bar with the traffic lights on the left. The grep shows these gaps.

1. There is no autostart plugin in src-tauri/Cargo.toml.
2. There is no handler for window close or dock reopen, so the app probably quits when the last window closes. Check this first.
3. There is no deep link plugin and no rustyex:// handler, although DESIGN.md names rustyex://oauth as a fallback.
4. tauri.conf.json sets no window effects.
5. The code never sets an interruption level, a thread identifier or an attachment on a notification.
6. The CSS has prefers-reduced-motion and prefers-reduced-transparency rules. It has no prefers-contrast rule.
7. The app has one window. No code builds a second webview window.

## Ideas

### M01 Launch at login and stay running after close

- User problem. A chat client must run to deliver notifications. Users restart the Mac and forget to open it. They close the window and the app quits.
- Feature. A setting Open at login, with an option to start hidden. Closing the window hides it. A click on the dock icon or the tray item brings it back.
- Tauri support. Tauri. The autostart plugin lists macOS and uses a LaunchAgent. Window hide and the reopen event are core APIs. Source https://v2.tauri.app/plugin/autostart/
- Demand. High. Every major chat client has it.
- Effort. Low.
- Needs. Local only.
- Note. A LaunchAgent entry shows in System Settings, General, Login Items. A modern alternative is SMAppService in ServiceManagement through objc2 and gives the user a clear switch. Check https://developer.apple.com/documentation/servicemanagement/smappservice

### M02 Time sensitive, grouped notifications with sender avatars

- User problem. A Focus mode silences all rustyex notifications, also direct messages from the boss. A busy space makes a long stack of single banners. Banners show no face.
- Feature. Set the interruption level per notification. Direct messages and mentions use time sensitive, so Focus lets them through when the user allows it in the Focus settings. Muted level spaces use passive. Set threadIdentifier to the space id so macOS groups the banners per space. Attach the sender avatar as a notification attachment.
- Tauri support. objc2. The Tauri notification plugin has no such fields. rustyex already posts through UNUserNotificationCenter, so the change is small. Source https://developer.apple.com/documentation/usernotifications/unnotificationinterruptionlevel and https://developer.apple.com/documentation/usernotifications/unmutablenotificationcontent
- Demand. High. Missed direct messages in Focus and unreadable banner stacks are a common complaint in chat apps. This is our estimate.
- Effort. Low.
- Needs. Local only. The avatar comes from the people cache.
- Note. The time sensitive level can need the Time Sensitive Notifications capability in the signing profile. Check before shipping. Communication Notifications with INSendMessageIntent show a round avatar and need an extra entitlement. Skip them for now.

### M03 Dictation, spell check and Writing Tools in the composer

- User problem. Mac users dictate with the Edit menu or the microphone key and expect red underlines and autocorrect.
- Feature. Verify that the composer textarea gets native dictation, spell check, autocorrect, text replacement and Writing Tools. Fix any gap with the spellcheck and autocorrect attributes.
- Tauri support. Tauri. The composer is a native textarea in WKWebView, so the system supplies these. The Tauri menu page says macOS injects Writing Tools entries into an Edit menu. Source https://v2.tauri.app/learn/window-menu/
- Demand. Medium. Users notice when it is missing.
- Effort. Low. It is a test pass.
- Needs. Local only.
- Note. Writing Tools overlaps with the Rewrite button. Both can stay. WKWebView has a writingToolsBehavior property in macOS 15 and later, check https://developer.apple.com/documentation/webkit/wkwebview. Dictation needs the Speech Recognition or Siri setting on in the system. The Info.plist needs no key for it.

### M04 URL scheme for open, compose and join

- User problem. People start rustyex actions from Shortcuts, Alfred, Raycast, a calendar link or a script. Today only the GUI starts them.
- Feature. Register the scheme rustyex. Support rustyex://space/ID, rustyex://compose?space=ID with optional text, and rustyex://join-next. Compose only fills the draft and never sends. The user confirms.
- Tauri support. Tauri. The deep link plugin supports macOS. It needs the scheme in the bundle config and works only in an installed app in /Applications. Dynamic registration does not work on macOS. Source https://v2.tauri.app/plugin/deep-linking/
- Demand. Medium. Power users ask for it. The Shortcuts action Open URLs reaches it without any App Intent, so it also covers part of M19.
- Effort. Low.
- Needs. Local only.
- Note. Any web page can trigger a URL. Never send or join without a click.

### M05 Quick Look on attachments

- User problem. Mac users press Space on a file to see it. rustyex has its own viewer for images and PDF. Word, Pages, Numbers, Keynote, Markdown and many other types only offer a download.
- Feature. Space on a file attachment downloads it to a temp folder and opens the Quick Look panel.
- Tauri support. objc2 for a native QLPreviewPanel with the QuickLookUI framework. A quick start is to run qlmanage -p on the temp file. qlmanage opens a floating window that the app does not own, so it is a stop gap. Source https://developer.apple.com/documentation/quicklookui/qlpreviewpanel
- Demand. Medium.
- Effort. Low with qlmanage and medium with the panel.
- Needs. REST for the download, which rustyex already does. Quick Look itself is local.
- Note. Delete the temp file after use.

### M06 Window vibrancy and system accent color

- User problem. Apps with a translucent sidebar and the system accent color look native. A flat opaque sidebar looks like a web page.
- Feature. Give the room list a sidebar material with the window effects option, and follow the accent color of System Settings. Keep an opaque fallback when Reduce Transparency is on. The CSS already has a prefers-reduced-transparency rule.
- Tauri support. Tauri. The window config has a windowEffects option and the macOS materials come through it. The webview needs a transparent background, so the CSS of the sidebar changes. Source https://v2.tauri.app/reference/config/ and https://v2.tauri.app/learn/window-customization/ . The CSS color keyword -apple-system-control-accent in WebKit gives the accent color, check.
- Demand. Low to medium. It is a polish item that people do not file as a request.
- Effort. Low.
- Needs. Local only.
- Note. Transparency costs some contrast. Test it with M08.

### M07 Drag files out of rustyex

- User problem. A user wants to drop an attachment on the Desktop, in Mail or in another chat. Today they download first.
- Feature. Drag a file attachment or an image from a message into Finder or another app.
- Tauri support. Tauri plugin. The tauri-plugin-drag crate from CrabNebula starts a drag from a Tauri 2 window on macOS. Source https://github.com/crabnebula-dev/drag-rs
- Demand. Medium.
- Effort. Low. The file must exist on disk, so the plugin needs a download first.
- Needs. REST for the download, which rustyex already does.
- Note. The drag needs a drag preview icon.

### M08 Accessibility pass with VoiceOver

- User problem. Blind and low vision users and enterprise buyers need VoiceOver support. Many companies ask for a VPAT before they approve a client.
- Feature. Test the main flows with VoiceOver. Add a prefers-contrast rule and a stronger focus ring. Announce new messages of the open space with aria-live, which exists in some views. Make each message a VoiceOver rotor stop. Check Full Keyboard Access for every control. DESIGN.md already lists ACC-01 as partial.
- Tauri support. Tauri. WKWebView maps ARIA to the macOS accessibility tree. The app has about 280 aria-label attributes and role log in the message list, so the base is there. Source https://developer.apple.com/design/human-interface-guidelines/accessibility
- Demand. High in enterprise. It is a legal requirement in the EU for many buyers. This is our estimate.
- Effort. Medium. The audit is the work.
- Needs. Local only.
- Note. Accessibility Inspector comes with Xcode. A manual VoiceOver run needs no tool.

### M09 Pop out a space into its own window

- User problem. Users keep one space or one call chat on a second screen while they work in another space. Split view helps only inside one window.
- Feature. Pop out a space into a separate window from the space menu or by drag. Restore the window layout on start.
- Tauri support. Tauri. The window builder creates more webview windows. Each webview has its own JavaScript state, so shared state needs events through Rust. Source https://v2.tauri.app/learn/window-customization/
- Demand. Medium to high. Slack, Teams and Webex offer it.
- Effort. Medium. The state sync is the work.
- Needs. Local only.
- Note. The notification reply and the unread count must still work with several windows.

### M10 Spotlight search for spaces and people

- User problem. Mac users press Cmd+Space and type a name. They find files and contacts but not the space with a colleague.
- Feature. Index spaces and people in Core Spotlight. A result opens rustyex at that space. An opt in setting adds message text. The index stays on the Mac.
- Tauri support. objc2. The objc2 project has a Core Spotlight binding, check the crate list on https://docs.rs/objc2-core-spotlight. Opening from a result needs the continue user activity callback on the app delegate. Tauri does not expose it, so a small class patch through objc2 is needed. Source https://developer.apple.com/documentation/corespotlight and https://developer.apple.com/documentation/foundation/nsuseractivity
- Demand. Medium. The global shortcut and the command palette cover part of it.
- Effort. Medium.
- Needs. Local only.
- Note. Spotlight shows message text in the system search, also while screen sharing. Keep message indexing off by default. Deleted messages and sign out must remove the entries.

### M11 Touch ID app lock

- User problem. A shared or unattended Mac shows chat history to anyone. Some companies require a lock.
- Feature. Lock the window after a set idle time or when the screen locks. Unlock with Touch ID or the password. Hide notification text while locked.
- Tauri support. objc2. LocalAuthentication has no Tauri plugin in core. The LAContext call needs a block reply, which block2 handles. Use the policy that allows the password as fallback. Source https://developer.apple.com/documentation/localauthentication
- Demand. Medium in enterprise.
- Effort. Medium. The lock screen state and the notification rule are the work.
- Needs. Local only.
- Note. This protects the view only. The SQLite cache stays readable on disk. Say so in the setting text.

### M12 Search text inside images

- User problem. People post screenshots of errors, tables and whiteboards. Search never finds the text in them.
- Feature. Run text recognition on received images in the background and add the text to the search index and to the Ask tab.
- Tauri support. objc2. The Vision framework has VNRecognizeTextRequest. It runs on the Mac, uses the Neural Engine and needs no download. Source https://developer.apple.com/documentation/vision/recognizing-text-in-images
- Demand. Medium. Slack and Teams search file text, and images are a known gap.
- Effort. Medium.
- Needs. Local only.
- Note. Run it only for cached images and cap the work per minute. Keep it opt in because the index then holds text from private images.

### M13 Live Text in the image viewer

- User problem. A user wants to select and copy text in an image, like in Preview or Safari.
- Feature. Select text, translate and look up in the image viewer.
- Tauri support. Unclear. Safari offers Live Text on web images. WKWebView may do it for an img element without code, check by test. If it does not, the VisionKit ImageAnalysisOverlayView needs a native overlay above the webview and is hard. Source https://developer.apple.com/documentation/visionkit/imageanalysis
- Demand. Medium.
- Effort. Low if WKWebView does it, high if not.
- Needs. Local only.
- Note. Test it first. Skip it if the test fails and use M12 instead.

### M14 Share sheet for messages and files

- User problem. A user wants to send a file or text from rustyex to Mail, Messages, AirDrop or Notes.
- Feature. A Share item in the message and file menus that opens the system share picker.
- Tauri support. objc2. NSSharingServicePicker needs an anchor view. Tauri has no plugin for macOS, since the sharesheet plugin targets mobile. The Share extension that receives items from other apps is G35 in FEATURE-GAPS.md and needs a Swift target. Source https://developer.apple.com/documentation/appkit/nssharingservicepicker
- Demand. Low to medium.
- Effort. Medium.
- Needs. Local only.

### M15 Services menu entries

- User problem. A user selects text in Safari or Notes and wants to send it to a space.
- Feature. Add the services Send to rustyex and New message with selection to the system Services menu and the right click menu.
- Tauri support. objc2. The Info.plist needs an NSServices array. The app needs a service provider object that handles the call. Tauri merges src-tauri/Info.plist, so the key is easy. The provider needs objc2 class code. Source https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/SysServices/Articles/properties.html
- Demand. Low. Few users know the Services menu.
- Effort. Medium.
- Needs. Local only, and REST for the send.
- Note. The M04 URL scheme covers most of this need at a lower cost.

### M16 Dock menu with recent spaces

- User problem. A right click on the dock icon shows only the system items.
- Feature. The dock menu lists unread spaces, Join next meeting and New message.
- Tauri support. objc2. Tauri has no dock menu API. The app delegate must answer applicationDockMenu, which means a patch of the delegate class from tao. Source https://developer.apple.com/documentation/appkit/nsapplicationdelegate/1428564-applicationdockmenu
- Demand. Low.
- Effort. Medium.
- Needs. Local only.
- Note. The tray menu already has the same actions. Window request user attention gives a dock bounce on a mention at low cost and Tauri supports it.

### M17 Mirror the system Focus into Do not disturb

- User problem. A user turns on the Work Focus and still hears the rustyex ring tone and in app sounds.
- Feature. Read the Focus state and turn on the rustyex Do not disturb with it.
- Tauri support. objc2. INFocusStatusCenter reports if any Focus is on. It needs the user to allow it and a usage text in Info.plist. It does not name the Focus. Source https://developer.apple.com/documentation/intents/infocusstatuscenter
- Demand. Low to medium.
- Effort. Medium.
- Needs. Local only.
- Note. M02 already lets Focus filter notifications. Only the in app sounds remain. Check the entitlement need.

### M18 Desktop widgets

- User problem. A user wants the next meeting and the unread count on the desktop or in Notification Center.
- Feature. A small and a medium widget with the next meeting, a Join button and the unread count.
- Tauri support. Swift target. WidgetKit widgets are app extensions written in SwiftUI. They read data through an app group or a file. Tauri cannot build them. Source https://developer.apple.com/documentation/widgetkit
- Demand. Medium.
- Effort. High. It needs a Swift target, an app group, signing of the extension and a post build step.
- Needs. Local only.
- Note. The tray item already shows both values.

### M19 Shortcuts actions with App Intents

- User problem. Power users chain actions in Shortcuts, such as Send a message after a calendar event or Get unread count.
- Feature. Intents for Send message, Open space, Join next meeting and Get unread count. They also show in Spotlight actions.
- Tauri support. Swift target. App Intents come from Swift code and build time metadata. A Rust only app cannot declare them. Source https://developer.apple.com/documentation/appintents
- Demand. Low to medium.
- Effort. High.
- Needs. Local only and REST for the send.
- Note. Start with M04. The Shortcuts action Open URLs reaches the same actions through the URL scheme.

### M20 Focus filters

- User problem. A user wants Work Focus to show only work spaces and Personal Focus to show only family spaces.
- Feature. A Focus filter in System Settings that sets a folder filter and a mute list in rustyex.
- Tauri support. Swift target. The filter is an intent that conforms to SetFocusFilterIntent. Source https://developer.apple.com/documentation/appintents/focus/defining_your_app_s_focus_filter
- Demand. Low.
- Effort. High.
- Needs. Local only.
- Note. Local rules and saved filters cover part of it without the system.

## Checked and not recommended

| Feature | Reason | Source |
|---|---|---|
| Handoff | It needs a second device that runs a rustyex or Webex client that accepts the activity. The Webex iOS app will not take it. A Mac to Mac case is rare. | https://developer.apple.com/documentation/foundation/nsuseractivity |
| Siri voice commands | They sit on App Intents and add little over M19. | https://developer.apple.com/documentation/appintents |
| Touch Bar | Apple removed it from new Macs. | https://developer.apple.com/design/human-interface-guidelines/ |
| Native window tabs | The app has split view and the command palette. M09 serves the multi window need. | https://developer.apple.com/documentation/appkit/nswindow/tabbingmode |

## Works without code, test only

| Feature | Note |
|---|---|
| Continuity Camera and iPhone as camera | It shows up as a camera device in getUserMedia. Test in the pre join view. |
| Video effects such as Center Stage, Portrait and Reactions | The system menu bar control applies them to any app that uses the camera. Test. |
| Stage Manager and full screen | The window has a normal frame and a minimum size. Test only. |
| Dark mode and accent | The CSS has prefers-color-scheme. See M06 for the accent. |

## Top 10 by value per effort

| Rank | ID | Feature | Value | Effort | Tauri support | Needs |
|---|---|---|---|---|---|---|
| 1 | M01 | Launch at login and stay running after close | High | Low | Tauri | local only |
| 2 | M02 | Time sensitive, grouped notifications with avatars | High | Low | objc2 | local only |
| 3 | M03 | Dictation, spell check and Writing Tools check | Medium | Low | Tauri | local only |
| 4 | M04 | URL scheme for open, compose and join | Medium | Low | Tauri | local only |
| 5 | M05 | Quick Look on attachments | Medium | Low | objc2 or qlmanage | REST |
| 6 | M06 | Window vibrancy and system accent color | Medium | Low | Tauri | local only |
| 7 | M07 | Drag files out of rustyex | Medium | Low | Tauri plugin | REST |
| 8 | M08 | Accessibility pass with VoiceOver | High | Medium | Tauri | local only |
| 9 | M09 | Pop out a space into its own window | Medium | Medium | Tauri | local only |
| 10 | M10 | Spotlight search for spaces and people | Medium | Medium | objc2 | local only |
