# Prior art and legal approach of third-party clients

Research date is 2026-12-17. This is a research note and not legal advice. Each fact has a source link. Facts marked "unconfirmed" come from secondary sources or could not be checked in a primary source.

## Short answer

1. Every project reviewed ships under an open license and never claims to be official.
2. Most projects carry a one line "not affiliated" notice. A few add a trademark line.
3. Vendors rarely act against open source clients. The clear conflicts involve closed or commercial products (Beeper Mini and Apple, LibreSignal and Signal, Slack IRC gateway removal).
4. Terms of service often forbid unofficial clients, even when the vendor does not enforce it. Discord is the clearest case.
5. The Cisco DevNet API license says credentials "may not be embedded in open source projects". This is the most relevant clause for the Webex client. It is unconfirmed whether this license covers Webex integrations.

## Does "rusty teams" exist

Yes. The project is danieldaeschle/rusty-teams.

- Source: https://github.com/danieldaeschle/rusty-teams
- Description from GitHub API: "A fast, native Microsoft Teams chat client."
- It was created on 2026-10-07 and has about 2,958 stars on 2026-12-17.
- Forks and derivatives include EmberTeams, Conflux, TeamsLite and DataCall. All show MIT licenses in the GitHub search results.

## Project by project

### Rusty Teams (Microsoft Teams)

- License is MIT. Source: https://github.com/danieldaeschle/rusty-teams
- Architecture. It speaks the Teams web APIs itself from Rust. It borrows tokens from a hidden Teams web page. It bundles no Microsoft code.
- Disclaimer. The README says "Unofficial, not affiliated with Microsoft. It uses the same web APIs as the Teams web app, which can change at any time."
- Login. The app opens a hidden Teams web page in a browser profile. A script picks the matching MSAL token from the page cache. The app never sees the password. Source is the README, section "Sign-in and tokens".
- The Google Calendar feature uses an OAuth client embedded in release builds. Users can paste their own client ID and secret. Source is the same README.
- Legal conflict. None found. Unconfirmed, because absence of evidence is weak.
- Distribution. GitHub Releases for Windows, Linux (AppImage, deb, rpm, Arch, Flatpak) and macOS. It also has a Homebrew cask from its own tap. The macOS app is not notarized yet. Source is the README, section "Install".

### teams-for-linux (Microsoft Teams)

- License is GPL-3.0. Source: https://github.com/IsmaelMartinez/teams-for-linux
- Architecture. It wraps the Teams web app in Electron. The README says it "wraps the Teams web version with enhanced Linux integration."
- Disclaimer. "This is an independent project, not affiliated with Microsoft."
- Login. Users sign in on the Microsoft web page inside the wrapper. No own app registration.
- Legal conflict. No Microsoft statement, takedown or lawsuit found in a web search and in the issue tracker search. Unconfirmed. Sources are https://github.com/IsmaelMartinez/teams-for-linux and https://github.com/IsmaelMartinez/teams-for-linux/issues
- Distribution. GitHub Releases, Flathub, Snap Store, AUR, and its own deb and rpm repositories. Source is the README, section "Installation". Flathub page is https://flathub.org/en/apps/com.github.IsmaelMartinez.teams_for_linux
- Relevant Microsoft terms. One copy of the Microsoft Services Agreement bars reverse engineering of the Services and bars unauthorized third party access. The copy was not checked on Microsoft's own site, so this is unconfirmed. Source is https://www.microsoft.com/en-us/servicesagreement/

### purple-teams (Microsoft Teams, libpurple)

- License is GPL-3.0. Source: https://github.com/EionRobb/purple-teams
- Description is "A MS Teams plugin for libpurple/Pidgin (3rd party client)". It talks to the Teams API itself.
- The README has no disclaimer or login notes that I could extract. Unconfirmed details.
- No legal conflict found.

### wee-slack (Slack)

- License is MIT. Source: https://github.com/wee-slack/wee-slack
- Architecture. A WeeChat script that speaks the Slack API itself.
- Login. Users give an OAuth token or a session token. The README calls OAuth "the official way". It lists drawbacks for both. The session token path needs the user to copy a token and the "d" cookie from the browser. Source is the README, section "Add your Slack API token(s)".
- Disclaimer. No disclaimer found in the README.
- Slack removed its IRC and XMPP gateways in 2018. Wee-slack and IRCCloud kept working through the API. Source is https://ihaveabackup.net/2018/03/09/slack-removes-irc-gateway/ and a search summary. Treat details as unconfirmed.
- Slack API terms bar using the APIs "to replicate or compete with the Services" and bar commercial distribution of apps without a separate agreement. Source is https://slack.com/terms-of-service/api
- Distribution is a script on GitHub and package managers. Unconfirmed.

### slack-term (Slack)

- License is MIT. Source: https://github.com/jpbruinsslot/slack-term
- Terminal client in Go. Login uses a user supplied Slack token in a config file.
- The last push was 2024-04-23. It is not clearly archived.
- No disclaimer or legal conflict found.

### Dissent (Discord)

- License is GPL-3.0. Source: https://github.com/diamondburned/dissent
- It speaks the Discord API itself.
- Login is by user token (recommended) or by username and password.
- Disclaimer quote from the README. "Using an unofficial client at all is against Discord's Terms of Service and may cause your account to be banned." It ends with "Please use Dissent at your own risk!"
- Discord response. A Discord infrastructure employee said on 2021-09-06 "we are never trying to ban third party clients (that aren't self-bots)". On 2021-09-07 the same person said "It's still against the TOS". Source is https://news.ycombinator.com/item?id=28435490
- Discord support rules say automating user accounts outside the bot API "is forbidden". Source is quoted at https://github.com/Bios-Marcel/cordless/wiki/Discord's-Policy (secondary).
- Distribution. Not checked. Unconfirmed.

### Ripcord (Slack and Discord)

- License is proprietary shareware, closed source. Source: https://cancel.fm/ripcord/ and https://wiki.archlinux.org/title/Ripcord
- The site says Slack compatibility is lost and updates stopped for years. It disabled the purchase link. Source is https://cancel.fm/ripcord/
- No vendor action found. The loss of function came from server side changes.

### mautrix bridges (WhatsApp, Slack, Discord)

- License is AGPL-3.0. Sources: https://github.com/mautrix/whatsapp and https://github.com/mautrix/discord
- They speak the vendor protocol or web API themselves. They run as a server that the user hosts.
- Login for Discord and WhatsApp is by user account token or by pairing. Guides warn that Discord may ban the account. Source is https://matrixdocs.github.io/docs/bridges/discord (secondary).
- A blog says WhatsApp bans attach to the phone number. Unconfirmed. Source is https://www.dragapp.com/blog/whatsapp-mcp-server/
- No takedown found.

### Beeper (multi network)

- Product is commercial and built on mautrix bridges. Source is https://en.wikipedia.org/wiki/Beeper_(software)
- Conflict. Beeper Mini used a reverse engineered iMessage method. Apple blocked it in December 2023. Beeper stopped new iMessage connections later. Sources are https://www.theregister.com/2023/12/18/beeper_blocked_imessage_whacamole_continues/ and the Wikipedia page.
- A search for a Meta cease and desist against Beeper found nothing. Unconfirmed.

### Signal forks (LibreSignal, Molly)

- Signal Desktop is AGPL-3.0. Source: https://github.com/signalapp/Signal-Desktop
- LibreSignal. In 2016 the Signal lead asked it to stop using Signal servers and the Signal name. This comes from secondary sources. Unconfirmed in a primary source. See https://www.schneier.com/blog/archives/2016/12/how_signal_is_e.html and https://news.ycombinator.com/item?id=27683415
- Molly is a fork that still connects to Signal servers. Whether Signal allows it is unclear. Sources conflict. See https://news.ycombinator.com/item?id=39447985
- Lesson. The name and the trademark caused the sharpest conflict, not the code.

### Existing Webex clients and wrappers

These matter most for this project.

- Webox (PianoNic). Rust and egui desktop client. MIT license. Created 2026-12-11. Source: https://github.com/PianoNic/Webox
  - Disclaimer. "Webox is NOT affiliated with, endorsed by, or connected to Cisco in any way. Webex and Cisco are trademarks of Cisco Systems, Inc."
  - Login. The source reads an OAuth client ID and secret from a build file. The file comment calls it the "OAuth client of the Webex desktop app". The repository file is empty. Source is https://github.com/PianoNic/Webox/blob/main/secrets.example.toml. The code comment says the token endpoint needs HTTP Basic auth with that secret. Using the official app's client credentials is a legal and ban risk. Unconfirmed whether Cisco knows.
  - It ships Cisco MIT licensed icons from Momentum UI and lists them in THIRD_PARTY_NOTICES.md.
  - Distribution. GitHub Releases installer, Linux script, Nix. No Homebrew.
- webex-lite (Hannes Schneidermayer). Swift macOS client. MIT license. Created 2026-12-14. Source: https://github.com/schneidermayer/webex-lite
  - Disclaimer. "Not affiliated with Cisco."
  - Login. "Sign in with Webex (EU accounts only)" or paste a Webex access token from developer.webex.com. Tokens go to the Keychain.
  - Distribution is a local install script.
- webex-tui (sgrimee). Terminal client. MIT license. Source: https://github.com/sgrimee/webex-tui
  - Disclaimer. "This crate is not maintained by Cisco, and not an official SDK. The authors are current developers at Cisco, but have no direct affiliation with the Webex development team."
  - It moved from an own OAuth integration (client ID and secret in a user config) to a local daemon called webex-bridge that holds the only Webex connection. The README says it stores the pairing secret in the login Keychain.
  - Distribution. A Homebrew tap (legacy builds) and GitHub release binaries.
- webex-teams-linux (tejzpr). Electron wrapper. Apache-2.0. Archived, last push 2021-06-09. Source: https://github.com/tejzpr/webex-teams-linux
- ksm2/webex-client. Web client that takes an access token from an environment variable. Source: https://github.com/ksm2/webex-client

No Cisco takedown, cease and desist or ban against any of these was found. Unconfirmed, because a search cannot prove absence.

## Cisco and Webex terms that apply

1. Webex for Developers Terms of Service, updated 2025-05-20. Source: https://developer.webex.com/terms-of-service
   - Section 3.3 puts the Webex SDKs and Widgets under the MIT License. The SDK repository LICENSE.md says the contents are MIT. It adds that AI effects such as noise reduction and virtual backgrounds fall under the Cisco General Terms. Source: https://github.com/webex/webex-js-sdk/blob/next/LICENSE.md
   - Section 4.3. "You agree not to incorporate any Cisco Trademarks or portions thereof into the name or logo of Your Apps."
   - Section 4.2 allows Cisco trademarks only to identify an App as compatible with Webex.
   - Section 8.2 bars promoting products that compete with Cisco, at Cisco's sole discretion. It targets promotion on the Developer Site, so its reach to a client app is unconfirmed.
   - Section 8.16 requires confidentiality of "Your Developer Site credentials". The page does not define the term.
   - The page has no rule on client secrets or on open sourcing an App. I could not extract it with certainty.
2. Cisco API License 1.1, a DevNet document. Source: https://developer.cisco.com/site/license/cisco-api-license/
   - "Your credentials may not be embedded in open source projects"
   - Bars use of the API to "substantially replicate and compete with the underlying Cisco product or service".
   - Bars overstating your "affiliation or relationship with Cisco".
   - It is unconfirmed whether this license governs Webex integrations. It is a general DevNet license and the Webex terms are separate.
3. Webex integration docs say the client secret is shown once and belongs on a server. They advise never exposing it in browser or mobile code. Source is a search summary of https://developer.webex.com/admin/docs/integrations. I could not fetch the page text. Unconfirmed.
4. An open pull request in the Webex JS SDK adds public OAuth client support, so a client can use PKCE without a secret. Source: https://github.com/webex/webex-js-sdk/pull/5248. Status unconfirmed. Whether the Webex OAuth server accepts a public client without a secret was not confirmed.
5. Token lifetimes were not confirmed in this research.

## Common patterns

1. Open license, usually MIT or GPL-3.0. AGPL for server bridges.
2. A short "unofficial, not affiliated" notice near the top of the README. Webox adds the trademark owner line.
3. The product name avoids the vendor mark where possible. Webox and webex-lite still include "Webex" in the name. Rusty Teams and teams-for-linux include "Teams". Unconfirmed whether any vendor objected.
4. Three login models exist.
   - Borrow the web session (Rusty Teams, teams-for-linux, wee-slack session token, Dissent token). This is the most likely to breach terms.
   - User supplied token (webex-lite, slack-term, ksm2/webex-client). The legal risk moves to the user.
   - Own OAuth app registration (old webex-tui). This is the cleanest for terms. It conflicts with an embedded secret in open source.
5. Projects that talk to the vendor API themselves do not bundle vendor binaries. Wrappers ship the vendor web app at run time and not in the repository.
6. Distribution. GitHub Releases first. Then Homebrew tap, Flathub, Snap, AUR. Rusty Teams uses its own Homebrew tap. teams-for-linux uses Flathub and Snap with no reported trouble.
7. Vendor action is rare. The documented cases involve commercial products or closed projects (Beeper Mini, LibreSignal, Slack gateways). Discord says the terms forbid third party clients but does not hunt users.
8. Projects with ban risk say so in the README (Dissent).

## Risks for a Webex client

1. Embedded OAuth secret. Never commit a shared client secret. The Cisco API license text forbids it, and Webex docs warn against secrets in client code. Webox shows the risky pattern by pointing at the Webex desktop app credentials.
2. Impersonating the official app. Using the client ID of the Cisco desktop app is the highest risk. Cisco can revoke it and break all users. It may count as circumventing access controls.
3. Name and logo. Webex terms section 4.3 bars Cisco marks in an App name or logo. Pick a name without "Webex". Use "for Webex" only in descriptive text. Do not use Cisco icons. Webox ships Momentum icons under MIT, which is a separate license question.
4. Competing product wording. The Cisco API license bars using the API to "substantially replicate and compete" with the Cisco product. A full desktop client can be read that way. Unconfirmed how Cisco reads it.
5. SDK bundling. The Webex JS SDK is MIT except for AI effects under Cisco General Terms. Do not bundle the AI effects code.
6. Account risk for users. A user token or a web session login moves the ban risk to the user. State this in the README, as Dissent does.
7. Dependence on private endpoints. Rusty Teams warns that the web APIs "can change at any time". Public APIs have lower breakage risk.
8. Distribution. GitHub Releases and a Homebrew tap seem tolerated for similar projects. A Cisco complaint would most likely target the name, the logo or the credentials first.

## Practical recommendations

1. Pick a name that has no Webex or Cisco mark. State compatibility in the description only.
2. Add the README notice. "Unofficial. Not affiliated with, endorsed by, or connected to Cisco. Webex and Cisco are trademarks of Cisco Systems, Inc."
3. Do not embed any client secret in the repository or in release builds. Let each user create an own Webex integration or paste a personal token. Check if a public client with PKCE works.
4. Use public documented REST and WebSocket APIs. Do not read tokens from the official app.
5. Do not copy Cisco icons or assets. Use own artwork.
6. Keep the SDK out of the repository. Link instructions for users to fetch it.
7. Ask Cisco DevNet support for a written answer on three points. Whether the Cisco API license covers Webex integrations. Whether a desktop client counts as a competing product. Whether a shared public client is allowed.
8. Use MIT or Apache-2.0 for the code to match the other Webex clients. Add a THIRD_PARTY_NOTICES file.
