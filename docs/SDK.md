# Webex SDK for in-app calls

rustyex calls work in two ways.

1. Without the SDK, rustyex opens meetings in the official Webex app. The buttons say "Join in Webex".
2. With the Webex JS SDK, calls run inside rustyex. This gives the pre-join preview, video backgrounds, the live transcript and the extended Webex features.

Messaging, files, people and scheduling use the Rust REST client. They work in both ways.

## Why you install the SDK yourself

The Webex SDK is Cisco code under Cisco terms. Parts of it are proprietary. rustyex does not include it and does not download it. You fetch it from npm yourself. By doing so you accept the Cisco terms for it. See [LICENSING.md](LICENSING.md).

The default rustyex build has no Cisco code. At run time it loads the one file that you put into the app data folder.

## Get the SDK

You need the browser bundle of the `webex` npm package. It is the file `umd/webex.min.js`. It sets the global `Webex`. The first line of the file is `/*! Webex JS SDK v3.13.1 */`.

Settings, Advanced shows a command for your system with a copy button. It downloads the npm package `webex` 3.13.1 under the Cisco terms and writes `webex-sdk.js` into the SDK folder. You do not need Node or pnpm. The same commands are below.

### macOS

Paste this into Terminal.

```sh
mkdir -p "$HOME/Library/Application Support/dev.rustyex.app/sdk" && cd "$HOME/Library/Application Support/dev.rustyex.app/sdk" && curl -fsSL https://registry.npmjs.org/webex/-/webex-3.13.1.tgz | tar -xzO package/umd/webex.min.js > webex-sdk.js
```

### Linux

Paste this into a terminal. It needs curl.

```sh
mkdir -p "$HOME/.local/share/dev.rustyex.app/sdk" && cd "$HOME/.local/share/dev.rustyex.app/sdk" && curl -fsSL https://registry.npmjs.org/webex/-/webex-3.13.1.tgz | tar -xzO package/umd/webex.min.js > webex-sdk.js
```

If `XDG_DATA_HOME` is set, the folder is `$XDG_DATA_HOME/dev.rustyex.app/sdk`. Settings, Advanced shows the exact folder.

### Windows

Paste this into PowerShell. Windows 10 and 11 include curl.exe and tar.exe.

```powershell
$d = "$env:APPDATA\dev.rustyex.app\sdk"; New-Item -ItemType Directory -Force $d | Out-Null; Set-Location $d; curl.exe -fsSL -o webex.tgz https://registry.npmjs.org/webex/-/webex-3.13.1.tgz; tar.exe -xzf webex.tgz package/umd/webex.min.js; Move-Item -Force package/umd/webex.min.js webex-sdk.js; Remove-Item -Recurse -Force webex.tgz, package
```

### By hand

1. Download https://registry.npmjs.org/webex/-/webex-3.13.1.tgz.
2. Open the archive and take the file `package/umd/webex.min.js`.
3. Rename it to `webex-sdk.js` and put it into the SDK folder that Settings, Advanced shows.

6. Open rustyex. Go to Settings, then Advanced. The section "Install the Webex SDK file" shows the folder and opens it in Finder or the file manager. Click "Check the file" after you placed the file. Settings, Meetings has "Check again" with the version and the size of the file.
7. Turn on "Join meetings in rustyex".

Use `webex.min.js`. The other files in `umd` are smaller parts of the SDK and miss features. rustyex refuses a file that has no Webex banner or no `exports.Webex` in its first bytes.

## Version

rustyex was tested with 3.13.1. Another version loads too, and Settings says that it is untested. The SDK uses internal Webex APIs, so a new version may break calls.

## What rustyex checks

The command `sdk_file_status` reads the file and returns `exists`, `size`, `sha256`, `version`, `valid`, `problem` and `tested`. A file is valid when it has a size between 0.5 MB and 64 MB, starts with the Webex JS SDK banner and has `exports.Webex` in its first 1024 bytes. The SHA-256 is for your records. rustyex does not compare it with a list.

The check cannot prove that the file is the real SDK. rustyex runs the file with the rights of the app, like any code that you install. Install only a file that you fetched yourself from npm.

## Settings

In Settings, Meetings, the box "Webex SDK" shows

- the state, the version and the size of the file,
- the path of the file,
- a button "Check again" that reads the file again,
- a button "Remove" that stops the calls and deletes the file.

A new file loads at the next start of rustyex when another file is already loaded in this run. Settings tells you when this applies.

## How the file loads

The loader reads the file through the Tauri asset protocol with a script tag. This keeps `unsafe-eval` and blob scripts out of the policy.

- `src-tauri/tauri.conf.json` turns on `assetProtocol` with the scope `$APPDATA/sdk/webex-sdk.js`. The scope is the one file.
- The `script-src` of the CSP has `asset:` and `http://asset.localhost`.
- The Cargo feature `protocol-asset` of `tauri` is on.

The SDK loads two helper files from a Cisco CDN when it needs them. These are the end-to-end encryption module and a root certificate list. The CSP allows https and wasm for this. Both are the same in the bundled build.

## HTTP requests of the SDK

The webview adds the header Origin tauri://localhost to every request. Webex answers 400 with an empty body to that origin. The app installs a shim for XMLHttpRequest before the SDK loads. It sends requests to https hosts ending in .wbx2.com, .webex.com, .ciscospark.com and .webexcontent.com through the Tauri command sdk_http. That command uses reqwest and sends no Origin header. The code is in src/lib/bridge/httpShim.ts and src-tauri/src/commands/sdkhttp.rs. Other requests, such as the model download, use the real XMLHttpRequest. Bodies cross the bridge as base64, so a very large upload costs memory.

The Mercury websocket has the same problem. WKWebView sends the Origin header on the handshake, and Webex may refuse it. The SDK takes its socket class from Socket.getWebSocketConstructor, which returns the global WebSocket. The app replaces that global with the shim in src/lib/bridge/wsShim.ts before the SDK loads. A wss socket to a Webex host first opens in the webview. When it closes before it opens, the next socket to a Webex host opens in Rust through sdk_ws_open in src-tauri/src/commands/sdkws.rs. When a Rust socket fails before it opens, the next one uses the webview again, so the two paths alternate while the network is down. Once a webview socket opened, the webview path stays. Rust closes a socket with code 1001 after two minutes without a command from the window. Only the window that opened a socket may send to it or close it. A socket holds at most 256 queued frames, and one more closes it with code 1008 and the error "send queue full". A window may hold at most 8 sockets. The SDK pings every 15 seconds and reconnects after 1001. Rust uses tokio-tungstenite, checks the host list of sdk_http, sends no Origin and relays frames to the calling window through the event sdk-ws. ui.log shows one line per step with the prefix [sdkws] and the host only. A line "native failed ... code=1006" followed by "next sockets open in Rust" means the webview socket was refused or the network was down. Lines "rust open" and "rust first frame" after it mean that live events reach rustyex through Rust.

## Video backgrounds

Video backgrounds use the Cisco SDK effect. The effect loads its model from models.intelligence.webex.com and sends the user's access token with the request. The official Webex app does the same. The CSP in src-tauri/tauri.conf.json allows that host for script-src and worker-src. The own MediaPipe code in src/lib/calls/background is unused. It stays for the later SIP path.

## Test a real call

The automated tests use a small fake bundle that sets the same global. They cannot start a call. To test a real call, do this.

1. Install the SDK as above and click "Check again". The box must show "Installed".
2. Log in. Turn on "Join meetings in rustyex".
3. Open the Settings, Audio and video, and pick a video background.
4. Start a meeting from the calendar, or call a person. The pre-join page must show your camera with the background.
5. Join. A second person or the Webex app on a phone joins the same meeting. Check audio, video and screen share.
6. If the call does not start, run the app from a terminal. Read the line "Call service did not start" in the log, and the box in Settings.

## Developers

A developer can bundle the SDK into the app. Set `RUSTYEX_SDK=bundled` at build time. See [DEVELOPMENT.md](DEVELOPMENT.md). The bundled build and the run time loader share the same call code in `src/lib/calls/sdkCore.ts`.
