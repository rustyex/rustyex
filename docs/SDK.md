# Webex SDK for in-app calls

rustyex calls work in two ways.

1. The default build opens meetings in the official Webex app. It has no Cisco SDK code. The buttons say "Join in Webex".
2. A build or an install with the Webex JS SDK runs calls inside rustyex. This gives the pre-join preview, video backgrounds and the live transcript.

Messaging, files, people and scheduling use the Rust REST client. They work in both ways.

## Why the SDK is optional

Parts of the SDK are Cisco proprietary code. The default build leaves them out. See [LICENSING.md](LICENSING.md).

## Video backgrounds

Video backgrounds use the Cisco SDK effect. The effect loads its model from models.intelligence.webex.com and sends the user's access token with the request. The official Webex app does the same. The CSP in src-tauri/tauri.conf.json allows that host for script-src and worker-src. The own MediaPipe code in src/lib/calls/background is unused. It stays for the later SIP path.

## Get the SDK

Loading the SDK at run time is planned. It does not work yet. These steps prepare the files.

1. Install Node and pnpm.
2. Make an empty folder and open it in a terminal.
3. Run `pnpm init`.
4. Run `pnpm add webex@3.13.1`. This fetches the SDK from npm under the Cisco General Terms.
5. The planned loader needs the SDK as one file named `webex-sdk.js`. The packing step will be added here when the loader ships.
6. Put the file into the folder `sdk` inside the rustyex app data folder. On macOS this is `~/Library/Application Support/<app identifier>/sdk/`. The app shows the exact path through the command `sdk_file_status`.

## Checksum

rustyex reads the file and computes its SHA-256. The command `sdk_file_status` returns `exists`, `size` and `sha256`. The planned loader compares the SHA-256 with a list of known good versions. It refuses a file with another checksum.

## Settings

In a build without the SDK, the setting "Join meetings in rustyex" is off and shows "Needs the Webex SDK". Turn it on after the loader ships and the file is in place.

## Developers

A developer can bundle the SDK into the app. Set `RUSTYEX_SDK=bundled` at build time. See [DEVELOPMENT.md](DEVELOPMENT.md).
