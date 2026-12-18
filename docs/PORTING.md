# Porting rustyex to Linux and Windows

rustyex is built and tested on macOS. This file lists every macOS-only part, the planned replacement on Linux and Windows, and the state of each. Phase 1 makes the workspace compile on all three systems and adds CI. Later phases fill in the replacements.

## State after phase 1

- The workspace type checks for x86_64-unknown-linux-gnu and x86_64-pc-windows-msvc. Clippy with -D warnings is clean for both targets.
- The check ran on a Mac as a cross check. The section Cross check explains how and what it skips.
- No Linux or Windows build has run yet. The first real build happens in CI.
- Every macOS-only feature returns a clear error or does nothing on the other systems. No feature has a working replacement yet unless the table says so.

## State after phase 2

- Linux has working code for notifications with a Reply button, the audio device list, a microphone fallback for voice clips and the native window frame.
- Shortcuts use Ctrl on Linux and Windows and Cmd on macOS. Hints, the palette, the shortcut sheet and the hotkey hint follow the platform.
- tauri.linux.conf.json sets the bundle targets deb and AppImage.
- The section Linux build in Docker has the result of the first Linux build.

## State after phase 3

- Windows has working code for the audio device list and the microphone fallback for voice clips through cpal and WASAPI. Notifications use the same plugin code as Linux, with a Reply button as a toast action.
- The secret store on Windows is the Credential Manager through keyring with windows-native. This was set in phase 1. The largest value is the OAuth credentials JSON with two tokens and two times. With Webex tokens of about 110 characters that is about 350 characters. The limit is 2560 bytes per entry, about 1280 UTF-16 characters. No real token was measured.
- tauri.windows.conf.json sets the bundle targets msi and nsis and turns the native title bar on and the transparent window off.
- The SDK request shim runs on every system. It drops the Origin of WebView2 the same way as tauri://localhost.
- The mock data shows the data folder of the system, for example %APPDATA%\dev.rustyex.app on Windows.
- cargo xwin check passes for x86_64-pc-windows-msvc on a Mac. The section Windows cross check has the details.
- CI on windows-latest stopped in the build script of ort-sys. The section ONNX Runtime on Windows has the cause and the fix.

## State after phase 4

Phase 4 reviewed the diff of phases 1 to 3 and fixed these problems.

- A second launch on Linux and Windows started a second process on the same cache. The close button only hides the window, and GNOME shows no tray, so the hidden window was out of reach. tauri-plugin-single-instance now brings the running window to the front. macOS needs no plugin, because the Dock reopens the running app.
- Voice clips on Linux never reached the cpal recorder after a denied microphone. Tauri sets no permission handler on WebKitGTK. WebKitGTK most likely denies a request that no handler answers. This is untested. Linux now falls back on every error. Windows keeps a denial, because WebView2 asks the user.
- Export of a space returned an error off macOS. It now saves to the Downloads folder with a unique name and names the path in the note.
- The file viewer offered Quick Look and Copy file on all systems. Linux and Windows now show only the actions that work. Copy for the text of a text file stays.
- The Meetings view offered the Mac calendar on all systems. The section shows on macOS only.
- A settings file with the window material on would turn the page transparent on an opaque window. The page and the Rust setup ask for the material on macOS only.
- About 20 UI texts said "this Mac". DEVICE in src/lib/platform.ts gives "Mac" on macOS and "computer" elsewhere. Reveal in Finder and the hints for a denied microphone or camera name the file manager and the settings of each system. The Open System Settings button of the call preview shows on macOS only.
- The README has a section Platforms with what works on each system.

The review found no secrets in the new log lines. The new warn lines log keyring, cpal and notification errors only.

cargo xwin clippy --workspace --all-targets -- -D warnings passed for x86_64-pc-windows-msvc with the settings from the section Windows cross check. This covers the plugin and the export code. Linux was not checked in phase 4, because the Docker daemon did not run. The Linux code of phase 4 is the same code as on Windows, but the Linux build of tauri-plugin-single-instance is unchecked until CI runs. cargo tree for x86_64-unknown-linux-gnu shows that the plugin brings zbus 5 with async-io. keyring keeps its own zbus 4 with async-io. Neither turns on the tokio feature, so the decision about zbus in the section Decisions still holds.

## State after phase 5

- The Windows exe needs one DLL at start, DirectML.dll. ort links ONNX Runtime statically from onnxruntime.lib, so no onnxruntime.dll exists. The archive of ort-sys holds DirectML.dll and onnxruntime.lib only.
- tauri.windows.conf.json maps src-tauri/windows-dlls/DirectML.dll to DirectML.dll at the resource root. On Windows that is the folder of rustyex.exe in the msi and NSIS bundles. tauri-build also copies it to target/debug next to a dev build.
- scripts/stage-directml.mjs copies the DLL from the ort cache folder to src-tauri/windows-dlls. That folder is in .gitignore. The script reads the archive hash from dist.txt of ort-sys through cargo metadata. ORT_CACHE_DIR overrides the cache folder.
- CI builds the NSIS installer on windows-latest and the deb and the AppImage on ubuntu-latest with pnpm tauri build --debug. Each job uploads its bundles as a workflow artifact with 7 days retention. None of this has run yet.

### Windows build steps

tauri-build stops with a path error when src-tauri/windows-dlls/DirectML.dll is missing. This applies to every cargo build of src-tauri for a Windows target, also cargo test, clippy and cargo xwin check on a Mac. Stage the DLL first.

1. Create the junctions from the section ONNX Runtime on Windows. A cross check on a Mac needs the folders from the section Windows cross check.
2. Run cargo check -p rustyex-transcribe. The ort-sys build script downloads the archive into the ort cache folder.
3. Run node scripts/stage-directml.mjs. A Mac cross check runs the same command, because the ort cache of the Mac holds the Windows archive too.
4. When the script says that the cache folder does not exist, run cargo clean -p ort-sys and step 2 again. A restored target folder can skip the build script.


| Part | macOS today | Code | Linux plan | Windows plan | State |
|---|---|---|---|---|---|
| Secret store | Keychain through keyring with apple-native | crates/rustyex-core/src/auth.rs | Secret Service through keyring with async-secret-service, async-io and crypto-rust | Credential Manager through keyring with windows-native | Done in Cargo.toml. A failed Secret Service gets a hint on Linux. Untested on a real system |
| Notifications | Tauri notification plugin, plus UNUserNotificationCenter for the inline reply | src-tauri/src/notify.rs, src-tauri/src/reply.rs | Tauri notification plugin with a Reply button. A click and Reply open the message. No text field | Same code as Linux. The plugin shows a toast with a Reply button through tauri-winrt-notification. A click and Reply open the message | Linux done in phase 2. Windows done in phase 3. Untested on a real desktop |
| Calendar | EventKit through objc2-event-kit | src-tauri/src/calendar.rs, src/lib/MeetingsView.svelte | Not available. Returns Unsupported. The Meetings view hides the section | Same as Linux | Stub in place. Section hidden in phase 4 |
| Audio device switch | CoreAudio default devices | src-tauri/src/audio.rs | cpal lists the ALSA devices. No switching. The settings show the list read only | cpal lists the WASAPI devices. No switching. The settings show the list read only | Linux and Windows list devices. Switching is an open problem |
| Microphone capture | getUserMedia in the webview | src/lib/voice, src/lib/calls, src-tauri/src/mic.rs | Voice clips use getUserMedia when WebKitGTK has it. Otherwise cpal records in Rust. Calls still need WebKitGTK media support | WebView2 supports getUserMedia. Voice clips fall back to cpal when the webview capture fails | Voice clip fallback done on Linux and Windows. Calls unverified |
| Local language model | llama.cpp with Metal | crates/rustyex-llm | llama.cpp on the CPU. Vulkan as an opt-in feature later | llama.cpp on the CPU. Vulkan or CUDA as opt-in later | CPU build configured in Cargo.toml |
| Transcription | transcribe-rs with ONNX Runtime | crates/rustyex-transcribe | ort downloads its Linux binary | ort downloads its Windows binary. It links DirectML.dll at run time | Compiles. CI needs the folder fix from the section ONNX Runtime on Windows |
| Window decoration | titleBarStyle Overlay, hiddenTitle, trafficLightPosition, transparent window | src-tauri/tauri.conf.json, src-tauri/tauri.linux.conf.json, src/lib/Sidebar.svelte | Native title bar from tauri.linux.conf.json. Not transparent. The sidebar has no traffic light inset | Native title bar from tauri.windows.conf.json. No traffic light inset. Not transparent | Linux done in phase 2. Windows done in phase 3 |
| Window material | Liquid Glass and the sidebar material | src-tauri/src/window.rs, src/lib/glass.ts | No material. The page paints an opaque background | Mica or Acrylic through Tauri effects later | The setting is hidden off macOS. Since phase 4 the page and the Rust setup never ask for the material there |
| macOS private API | Tauri feature macos-private-api and macOSPrivateApi | src-tauri/Cargo.toml, tauri.conf.json | No effect | No effect | Kept as it is |
| Dock reopen | RunEvent::Reopen | src-tauri/src/window.rs | Tray click shows the window. A second launch shows it through tauri-plugin-single-instance | Same as Linux | Gated. Second launch done in phase 4 |
| Dock badge | set_badge_count | src-tauri/src/notify.rs | Works on Unity style docks only | Needs an overlay icon later | Open problem |
| Tray | Tauri tray with a menu bar title | src-tauri/src/shell.rs | Needs libayatana-appindicator. The title shows on some desktops | The title is not shown. The tooltip carries the count | Compiles |
| Quick Look | qlmanage | src-tauri/src/commands/files.rs | Returns an error. The file viewer hides the button | Same as Linux | Stub. Button hidden in phase 4 |
| Copy file to clipboard | osascript | src-tauri/src/commands/files.rs | Returns an error. The file viewer shows Copy only for text | Same as Linux | Stub. Button hidden in phase 4 |
| Save dialog for export | osascript | src-tauri/src/commands/export.rs | Saves to the Downloads folder with a unique name. tauri-plugin-dialog later | Same as Linux | Downloads fallback done in phase 4 |
| Clock settings | defaults read -g | src-tauri/src/diag.rs | The webview locale applies | The webview locale applies | Gated |
| UI log | ~/Library/Logs/rustyex | src-tauri/src/diag.rs | rustyex/logs in the local data folder | rustyex/logs in the local data folder | Done |
| Data folder move | Moves dev.rustex.app folders | crates/rustyex-core/src/migrate.rs | Nothing to move | Nothing to move | Gated |
| Launch at login | Tauri autostart plugin | src-tauri/src/lib.rs | XDG autostart entry | Registry run key | Plugin covers all systems. Untested |
| Global shortcut | Tauri global shortcut plugin | src-tauri/src/lib.rs | Works on X11. Wayland does not allow global shortcuts | Works | Open problem on Wayland |
| UI text and keys | Cmd shortcuts and "on this Mac" strings | src/lib/platform.ts, src/lib/keymap.ts, src/lib/hotkey.ts | Ctrl shortcuts and Ctrl hints. Super chords never fire app shortcuts. Texts say "this computer" | Same as Linux | Keys done in phase 2. Texts done in phase 4 |

## Decisions

- Platform code is gated with cfg(target_os). Each macOS module has a not(macos) twin with the same names and signatures.
- The existing gated modules stay as they are in phase 1. New platform code uses one shared trait with one implementation per platform.
- Every target names its keyring backend in crates/rustyex-core/Cargo.toml. Without a backend feature, keyring 3 falls back to a mock store in memory, and every secret would be lost on exit.
- Linux uses Secret Service through zbus. zbus is pure Rust, so the build needs no libdbus. zbus runs on async-io. Its tokio runtime can deadlock when keyring is called from inside the tokio runtime of the app.
- llama-cpp-2 has the metal feature on macOS only. Other systems build the CPU backend.
- The Tauri feature macos-private-api stays on for all targets. It has no effect off macOS, and tauri-build compares the feature list with tauri.conf.json.
- Pure helpers that only macOS code calls carry cfg_attr not(macos) allow(dead_code). This keeps clippy -D warnings clean on all targets without moving code.
- Phase 2 code uses one trait per area with one type per platform. audio.rs has AudioBackend, mic.rs has Microphone and reply.rs has ReplyNotifier. A type alias Platform picks the implementation.
- Notifications off macOS use the actions of tauri-plugin-notification 2.8. The plugin reports a click as the action tap and a button by its id. The notification carries its target in the extra data. Freedesktop servers have no text field, so Reply opens the message. KDE has an inline reply extension, but the plugin does not expose it.
- cpal builds with its default features. On Linux that is ALSA only. PipeWire and PulseAudio show up through their ALSA plugins as default, pipewire or pulse. Raw hardware names such as hw: and plughw: are hidden, because the sound server holds the hardware.
- The cpal stream lives on its own thread. The callback writes mono samples into a buffer and the level into an atomic. mic_stop joins the thread and returns a 16-bit mono WAV at about 16 kHz as raw IPC bytes.
- Voice clips use the webview recorder first. Linux falls back to cpal when getUserMedia or MediaRecorder is missing, or when the webview fails with an error other than a denied permission.
- tauri.linux.conf.json repeats the full window entry, because JSON merge patch replaces the windows array. A change to the window in tauri.conf.json must go into both files.
- The bundle targets deb and appimage are in tauri.linux.conf.json. tauri.conf.json keeps the target all, so the macOS bundle does not change. tauri.conf.json has the Linux bundle options. The deb recommends gnome-keyring and the GStreamer plugins. The AppImage bundles the GStreamer media framework.
- The nav rail and the sidebar header leave room for the window buttons on macOS only.
- The frontend reads the platform from the user agent in src/lib/platform.ts. This needs no plugin and works in the browser demo. The query flag ?platform=linux or ?platform=windows shows the other layout in the demo.
- On macOS the main modifier stays Cmd or Ctrl as before. On Linux and Windows it is Ctrl only. A chord with the Super key never runs an app shortcut there.
- Windows reuses the cpal code of Linux for the device list and the recorder. The module audio.rs has one cpal type for both systems. The ALSA name filter runs on Linux only.
- The frontend picks the Rust recorder through hasNativeRecorder in src/lib/voice/clip.ts. It is true on Linux and Windows.
- tauri.windows.conf.json repeats the full window entry, like the Linux file. A change to the window in tauri.conf.json must go into all three files.
- Mock paths come from appDataPath in src/lib/platform.ts. It follows app_data_dir of Tauri on each system.
- tauri-plugin-single-instance is a dependency on Linux and Windows only. It is the first plugin in the builder, as the plugin requires. Its callback shows the main window.
- The frontend hides an action that cannot work on the system. A Rust stub that returns an error stays as a second guard.
- UI texts use DEVICE from src/lib/platform.ts for the word Mac. Texts about macOS only features, such as the Mac calendar, keep the word Mac.
- Rust code finds the app data, the models, the transcripts and the SDK file through the Tauri path API. The core crate uses the dirs crate for the settings file and the debug token file. Only code that runs on macOS names ~/Library. legacy_folders in migrate.rs builds such paths, but only the macOS folder move calls it.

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

## Windows cross check

Phase 3 used cargo-xwin 0.25 on a Mac. It downloads the MSVC CRT and the Windows SDK headers and drives clang-cl. The run used these settings.

1. The rustup toolchain, /opt/homebrew/opt/llvm/bin and ~/.cargo/bin first on PATH. Homebrew LLVM brings clang-cl, llvm-lib and llvm-rc.
2. ninja from Homebrew. llama-cpp-sys-2 builds llama.cpp with CMake and Ninja.
3. XWIN_CACHE_DIR and CARGO_TARGET_DIR on an APFS sparse image on the external SSD. The SSD itself is exFAT, which has no symlinks and leaves ._ files.
4. The folders build/examples and build/deps in the target dir, for the reason in the next section.

With these settings cargo xwin check --workspace passed for x86_64-pc-windows-msvc. It built ring, llama.cpp through CMake and clang-cl, and the resource file through llvm-rc. cargo xwin clippy --workspace --all-targets -- -D warnings passed too. cargo xwin clippy --release for rustyex-core and rustyex-mcp passed, which covers the keyring calls. No stubs or fake compilers were needed, unlike in phase 1.

A full cross build is still blocked. Homebrew LLVM has no lld-link, so nothing links. The lld formula would add it. Tests cannot run on a Mac, and Wine was not tried. So the check proves that the code type checks and that the C parts compile. It proves nothing about linking, DirectML.dll or runtime behavior.

## ONNX Runtime on Windows

ort-sys 2.0.0-rc.12 downloads a static ONNX Runtime for Windows. The archive also holds DirectML.dll, and the feature copy-dylibs copies it next to the binaries. ort enables copy-dylibs by default, and transcribe-rs uses the default features of ort, so rustyex cannot turn it off.

The build script takes the third parent of OUT_DIR as the target folder. Cargo 1.100 uses a new build dir layout with OUT_DIR at target/debug/build/ort-sys/HASH/out. The third parent is now target/debug/build. The script links DirectML.dll there and then fails at target/debug/build/examples, because that folder does not exist. On Windows the copy fallback panics in dynamic_link.rs:42 with "The system cannot find the path specified". macOS and Linux never hit this, because their archives hold no DLL.

The CI fix creates target/debug/build/deps and target/debug/build/examples as junctions to target/debug/deps and target/debug/examples before the first cargo call. The DLL then lands next to the test binaries. The step replaces a real folder or a broken link that a cache restore brings back. Whether Swatinem/rust-cache keeps the junctions or the DLL links intact is unverified. ort-sys 2.0.0-rc.15 reads the target folder correctly, but transcribe-rs 0.3.12 does not build with it.

## Open problems

- llama.cpp on Linux and Windows is untested. CI must show that cmake and bindgen work. Windows may need LIBCLANG_PATH.
- The secret store is untested on a real Linux desktop. Secret Service needs a running keyring daemon such as GNOME Keyring or KWallet. Headless CI has none, so tests must not touch the real store. Release builds call keyring from synchronous Tauri commands. A locked keyring prompt can block that thread.
- Linux and Windows show the native title bar above the custom top bar.
- The webview on Linux is WebKitGTK. Camera, microphone and WebRTC for calls depend on its version and on GStreamer plugins. The Webex JS SDK is not tested there.
- The tray title and the dock badge behave differently per system. Unread counts need another place on Windows.
- Inline reply with a text field exists only on macOS. Linux has a Reply button that opens the message. GNOME shows the button only when the notification is expanded.
- On Wayland the window may not come to the front after a notification click, because the app has no activation token.
- Audio device switching on Linux needs PipeWire or PulseAudio. The settings show the devices read only.
- Tauri sets no permission handler on WebKitGTK, so WebKitGTK most likely denies every microphone and camera request. Voice clips fall back to cpal. Calls in rustyex need a permission handler through on_permission_request before they can work on Linux.
- The cpal recorder covers voice clips only. Calls need getUserMedia in WebKitGTK. It always records the default input device and accepts the sample formats f32, i16, i32 and u16.
- AppImage builds can need NO_STRIP=true on new distributions and APPIMAGE_EXTRACT_AND_RUN=1 without FUSE. Neither has run yet.
- Export saves to the Downloads folder without a dialog off macOS. It should move to tauri-plugin-dialog on all systems. Quick Look and Copy file have no replacement. The file viewer hides them.
- No signing exists for Linux or Windows. CI builds the NSIS installer, the deb and the AppImage as debug builds. The msi target is configured but not built in CI. Whether the AppImage bundles the GStreamer plugins on the runner is untested.
- The Windows exe imports DirectML.dll. Since phase 5 the msi and NSIS bundles ship it next to the exe as a bundle resource. Whether the installed app starts and loads this copy before the one in System32 is untested.
- A Windows developer machine needs the same junctions as CI, or cargo build fails in ort-sys. An upgrade to transcribe-rs with ort rc.15 removes this step.
- Windows toasts use the app identifier as AppUserModelID only for an installed app. A build run from target/debug shows toasts under the PowerShell name. A click on a toast after the app has quit is untested.
- The Mercury websocket of the SDK still sends the Origin of the webview. On Windows that is http://tauri.localhost. Whether Webex accepts it is unverified.
- Audio device switching on Windows needs the undocumented IPolicyConfig interface. The settings show the devices read only.

## Linux build in Docker

Phase 2 built the workspace inside the image rust:latest on Docker Desktop on a Mac. The container is linux/arm64, so this is aarch64-unknown-linux-gnu. It installed the apt packages from the CI file plus libclang-dev.

1. cargo clippy --workspace --locked -- -D warnings passed.
2. cargo test --workspace --locked passed. This build linked WebKitGTK, ALSA through cpal and llama.cpp on the CPU.

No window opened. Notifications, the Secret Service, the microphone and the bundles did not run.

A bind mount from the external exFAT SSD kept every container in the state Created. The source copy and the target dir must be on an APFS disk. On exFAT, macOS also writes AppleDouble files that start with ._, and tauri-build fails to read them as permissions. The target dir and CARGO_HOME lived in Docker volumes. They and the image were removed afterwards. Docker Desktop keeps the freed space in its disk image until it reclaims it.

The cross check from the section above also passed for x86_64-unknown-linux-gnu in debug and release and for x86_64-pc-windows-msvc. The fake archiver must accept the MSVC form -out:path.

## CI

.github/workflows/ci.yml runs on ubuntu-latest, windows-latest and macos-latest. Each job runs pnpm install, pnpm check, pnpm test, cargo test --workspace and cargo clippy --workspace -- -D warnings. The macos job then runs pnpm tauri build --debug --no-bundle. The windows job stages DirectML.dll before the first cargo call, runs pnpm tauri build --debug --bundles nsis, uploads the installer as the artifact rustyex-windows-nsis and checks with 7z that the installer holds DirectML.dll. The ubuntu job runs pnpm tauri build --debug --bundles deb,appimage with APPIMAGE_EXTRACT_AND_RUN=1 and NO_STRIP=true and uploads both files as the artifact rustyex-linux. Both artifacts stay for 7 days. Ubuntu installs libwebkit2gtk-4.1-dev, libgtk-3-dev, libayatana-appindicator3-dev, librsvg2-dev, libssl-dev, libasound2-dev, patchelf, pkg-config, cmake, clang, xdg-utils, file and the GStreamer plugin sets base, good and bad. The AppImage needs xdg-utils and the GStreamer plugins.

The ubuntu job ran out of disk while it built llama-cpp-sys-2. It now deletes /usr/share/dotnet, /usr/local/lib/android, /opt/ghc and /opt/hostedtoolcache/CodeQL first. All jobs set CARGO_INCREMENTAL=0 and CARGO_PROFILE_DEV_DEBUG=0 to keep the target folder small. The windows job creates the ort-sys junctions from the section ONNX Runtime on Windows.
