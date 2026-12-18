# Platforms

This file lists what works on each system.

rustyex is built and tested on macOS 13 and newer. The Rust code passed clippy and the tests in a Linux container in phase 2 of the port. It passes clippy in a Windows cross check on a Mac. CI is set up for all three systems, but the Linux and Windows jobs have not passed yet. No one has run rustyex on a Linux or Windows desktop yet. [docs/PORTING.md](PORTING.md) has the details and the open problems.

## macOS

Every feature in this README works on macOS.

## Linux

Linux has code for these parts.

- Messaging, search, the local cache, live transcription and the local language model on the CPU.
- Notifications with a Reply button. Reply opens the message, because Linux notifications have no text field.
- The list of audio devices. It is read only.
- Voice clips. rustyex records in Rust through ALSA when WebKitGTK cannot record.
- The native window frame, the tray item, launch at login and the global shortcut on X11.
- Export of a space to the Downloads folder.
- A second launch brings the running window to the front.
- Secrets in the Secret Service, for example GNOME Keyring or KWallet.
- Bundle targets for deb and AppImage. CI builds both as a debug build and keeps them as a workflow artifact for 7 days. This has not run in CI yet.

These parts do not work on Linux.

- Meetings from the Mac calendar.
- A text field for the reply in a notification.
- Switching the audio devices.
- Quick Look and copying a file to the clipboard. Copying the text of a text file works.
- The translucent window.
- The global shortcut on Wayland.
- Calls in rustyex depend on the media support of WebKitGTK and are untested.

## Windows

Windows has code for these parts.

- Messaging, search, the local cache, live transcription and the local language model on the CPU.
- Notifications as toasts with a Reply button. Reply opens the message.
- The list of audio devices through WASAPI. It is read only.
- Voice clips. WebView2 records, and rustyex uses its own recorder when WebView2 fails.
- The native title bar, the tray item, launch at login and the global shortcut.
- Export of a space to the Downloads folder.
- A second launch brings the running window to the front.
- Secrets in the Credential Manager.
- Bundle targets for msi and NSIS. Both ship DirectML.dll next to rustyex.exe. CI builds the NSIS installer as a debug build and keeps it as a workflow artifact for 7 days. This has not run in CI yet. A Windows build needs `node scripts/stage-directml.mjs` first. [docs/PORTING.md](PORTING.md) has the steps.

These parts do not work on Windows.

- Meetings from the Mac calendar.
- A text field for the reply in a notification.
- Switching the audio devices.
- Quick Look and copying a file to the clipboard. Copying the text of a text file works.
- The translucent window.
- A badge with the unread count on the taskbar. The tray tooltip shows the count.
