# Porting rustyex to Linux and Windows

rustyex is built and tested on macOS. This file lists every macOS-only part, the planned replacement on Linux and Windows, and the state of each. Phase 1 makes the workspace compile on all three systems and adds CI. Later phases fill in the replacements.

## State after phase 1

- The workspace type checks for x86_64-unknown-linux-gnu and x86_64-pc-windows-msvc. Clippy with -D warnings is clean for both targets.
- The check ran on a Mac as a cross check. The section Cross check explains how and what it skips.
- No Linux or Windows build has run yet. The first real build happens in CI.
- Every macOS-only feature returns a clear error or does nothing on the other systems. No feature has a working replacement yet unless the table says so.

## Inventory

| Part | macOS today | Code | Linux plan | Windows plan | State |
|---|---|---|---|---|---|
| Secret store | Keychain through keyring with apple-native | crates/rustyex-core/src/auth.rs | Secret Service through keyring with async-secret-service, async-io and crypto-rust | Credential Manager through keyring with windows-native | Done in Cargo.toml. Untested on a real system |
| Notifications | Tauri notification plugin, plus UNUserNotificationCenter for the inline reply | src-tauri/src/notify.rs, src-tauri/src/reply.rs | Tauri notification plugin. No inline reply | Tauri notification plugin. Inline reply needs toast actions later | Plugin path works on all systems. Reply is macOS only |
| Calendar | EventKit through objc2-event-kit | src-tauri/src/calendar.rs | Not available. Returns Unsupported | Not available. Returns Unsupported | Stub in place |
| Audio device switch | CoreAudio default devices | src-tauri/src/audio.rs | Not available. PipeWire or PulseAudio later | Not available. IMMDevice later | Stub returns an error |
| Microphone capture | getUserMedia in the webview | src/lib/voice, src/lib/calls | WebKitGTK needs media stream support and GStreamer. cpal in Rust is the fallback | WebView2 supports getUserMedia | Unverified |
| Local language model | llama.cpp with Metal | crates/rustyex-llm | llama.cpp on the CPU. Vulkan as an opt-in feature later | llama.cpp on the CPU. Vulkan or CUDA as opt-in later | CPU build configured in Cargo.toml |
| Transcription | transcribe-rs with ONNX Runtime | crates/rustyex-transcribe | ort downloads its Linux binary | ort downloads its Windows binary | Compiles. The macOS heap release call is gated |
| Window decoration | titleBarStyle Overlay, hiddenTitle, trafficLightPosition, transparent window | src-tauri/tauri.conf.json, src/lib/Sidebar.svelte | Native title bar for now. A custom title bar with decorations off later | Same as Linux | Open problem |
| Window material | Liquid Glass and the sidebar material | src-tauri/src/window.rs | No material. The page paints an opaque background | Mica or Acrylic through Tauri effects later | The setting has no effect off macOS |
| macOS private API | Tauri feature macos-private-api and macOSPrivateApi | src-tauri/Cargo.toml, tauri.conf.json | No effect | No effect | Kept as it is |
| Dock reopen | RunEvent::Reopen | src-tauri/src/window.rs | Tray click shows the window | Tray click shows the window | Gated |
| Dock badge | set_badge_count | src-tauri/src/notify.rs | Works on Unity style docks only | Needs an overlay icon later | Open problem |
| Tray | Tauri tray with a menu bar title | src-tauri/src/shell.rs | Needs libayatana-appindicator. The title shows on some desktops | The title is not shown. The tooltip carries the count | Compiles |
| Quick Look | qlmanage | src-tauri/src/commands/files.rs | Returns an error | Returns an error | Stub |
| Copy file to clipboard | osascript | src-tauri/src/commands/files.rs | Returns an error | Returns an error | Stub |
| Save dialog for export | osascript | src-tauri/src/commands/export.rs | tauri-plugin-dialog later | tauri-plugin-dialog later | Returns an error |
| Clock settings | defaults read -g | src-tauri/src/diag.rs | The webview locale applies | The webview locale applies | Gated |
| UI log | ~/Library/Logs/rustyex | src-tauri/src/diag.rs | rustyex/logs in the local data folder | rustyex/logs in the local data folder | Done |
| Data folder move | Moves dev.rustex.app folders | crates/rustyex-core/src/migrate.rs | Nothing to move | Nothing to move | Gated |
| Launch at login | Tauri autostart plugin | src-tauri/src/lib.rs | XDG autostart entry | Registry run key | Plugin covers all systems. Untested |
| Global shortcut | Tauri global shortcut plugin | src-tauri/src/lib.rs | Works on X11. Wayland does not allow global shortcuts | Works | Open problem on Wayland |
| UI text and keys | Cmd shortcuts and "on this Mac" strings | src | Ctrl and neutral strings | Ctrl and neutral strings | Open problem |

## Decisions

- Platform code is gated with cfg(target_os). Each macOS module has a not(macos) twin with the same names and signatures.
- The existing gated modules stay as they are in phase 1. New platform code uses one shared trait with one implementation per platform.
- Every target names its keyring backend in crates/rustyex-core/Cargo.toml. Without a backend feature, keyring 3 falls back to a mock store in memory, and every secret would be lost on exit.
- Linux uses Secret Service through zbus. zbus is pure Rust, so the build needs no libdbus. zbus runs on async-io. Its tokio runtime can deadlock when keyring is called from inside the tokio runtime of the app.
- llama-cpp-2 has the metal feature on macOS only. Other systems build the CPU backend.
- The Tauri feature macos-private-api stays on for all targets. It has no effect off macOS, and tauri-build compares the feature list with tauri.conf.json.
- Pure helpers that only macOS code calls carry cfg_attr not(macos) allow(dead_code). This keeps clippy -D warnings clean on all targets without moving code.

## Cross check

The Mac has no Linux or Windows C toolchain and no Docker daemon. A plain cargo check with --target stops in build scripts. Linux stops at ring and libsqlite3-sys, which need libc headers, and at the GTK sys crates, which need pkg-config. Windows stops at tauri-winres, which needs llvm-rc. The Windows run of ring failed while the disk was full, so that result is not clear. ring most likely needs a C compiler for MSVC too.

The cargo on PATH comes from Homebrew. It ignores targets that rustup installs, and rustup run stable cargo still finds the Homebrew cargo. Put the rustup toolchain first on PATH with $HOME/.rustup/toolchains/stable-aarch64-apple-darwin/bin. Use a target dir in a scratch folder, check one target at a time and delete the dir afterwards. Each target needs about 1.5 GB.

The type check used a copy of the workspace outside the repo with these changes.

1. A fake C compiler and archiver write empty object files. cargo check never links, so empty objects are enough.
2. A fake pkg-config answers every version query with 99.0.0.
3. DOCS_RS=1 makes ort-sys skip its download.
4. llama is off in the copy, and a stub stands in for LlamaEngine. The llama.cpp build needs cmake and libclang for the target.
5. llvm-rc from Homebrew LLVM is on PATH for the Windows resource file.

Both targets passed cargo clippy --workspace --all-targets -- -D warnings this way. The keyring calls in auth.rs build in release builds only, so rustyex-core and rustyex-mcp also passed cargo clippy --release for both targets. crates/rustyex-llm/src/llama.rs was not checked for Linux or Windows, because the llama.cpp bindings need a real C toolchain for the target. This check proves that the Rust code type checks. It proves nothing about linking, the C libraries or runtime behavior.

## Open problems

- llama.cpp on Linux and Windows is untested. CI must show that cmake and bindgen work. Windows may need LIBCLANG_PATH.
- The secret store is untested on a real Linux desktop. Secret Service needs a running keyring daemon such as GNOME Keyring or KWallet. Headless CI has none, so tests must not touch the real store. Release builds call keyring from synchronous Tauri commands. A locked keyring prompt can block that thread.
- The window has the native title bar and the custom top bar on Linux and Windows. The sidebar leaves room for traffic lights only on macOS. A later phase sets decorations off on these systems and draws window buttons, or keeps the native bar and hides the drag region.
- transparent is true in tauri.conf.json. WebKitGTK without a compositor can draw a black window. A tauri.linux.conf.json can turn it off. Tauri merges the platform file with JSON merge patch, which replaces the whole windows array, so the file must repeat the full window entry.
- The webview on Linux is WebKitGTK. Camera, microphone and WebRTC for calls depend on its version and on GStreamer plugins. The Webex JS SDK is not tested there.
- The tray title and the dock badge behave differently per system. Unread counts need another place on Windows.
- Inline reply from a notification exists only on macOS.
- Export, Quick Look and Copy file return errors. Export should move to tauri-plugin-dialog on all systems.
- No installer or signing exists for Linux or Windows. CI builds with --no-bundle only.

## CI

.github/workflows/ci.yml runs on ubuntu-latest, windows-latest and macos-latest. Each job runs pnpm install, pnpm check, pnpm test, cargo test --workspace, cargo clippy --workspace -- -D warnings and pnpm tauri build --debug --no-bundle. Ubuntu installs libwebkit2gtk-4.1-dev, libgtk-3-dev, libayatana-appindicator3-dev, librsvg2-dev, libssl-dev, libasound2-dev, patchelf, pkg-config, cmake and clang. The workflow has not run yet.
