# MCP server

rustyex has an MCP server. AI agents use it to work with your Webex account. The main use is to plan meetings. An agent can look at your spaces, messages, meetings and Mac calendar, find free time and, with your approval, send messages and schedule, change or cancel meetings.

The server follows the Model Context Protocol, current version 2026-07-28. It also answers clients that use the older versions 2025-11-25 and before. It uses the official Rust SDK [rmcp](https://github.com/modelcontextprotocol/rust-sdk) 3.16 under the Apache-2.0 license.

## How it works

1. The server runs inside rustyex. It listens on 127.0.0.1 only, so other computers cannot reach it.
2. It uses the streamable HTTP transport at `http://127.0.0.1:47830/mcp`. You can change the port.
3. Every request needs the header `Authorization: Bearer <token>`. A request without the right token gets HTTP 401.
4. The tools use the same engine and the same Webex client as the app. They open no second login.
5. The server is off until you turn it on. It works only while rustyex runs and you are logged in.

## Set up

1. Open Settings, Integrations in rustyex.
2. Turn on MCP server for AI agents. rustyex makes a token and stores it like your Webex login, in the keychain of a release build.
3. Copy the config for your agent from the same tab.
4. Restart the agent.

The tab shows the token with Show, Copy and Make a new token. A new token ends all connections that use the old one.

### Claude Desktop

Claude Desktop starts rustyex as a command. This is the stdio bridge. Open Settings, Developer, Edit Config in Claude Desktop and put the entry in `~/Library/Application Support/Claude/claude_desktop_config.json`.

```json
{
  "mcpServers": {
    "rustyex": {
      "command": "/Applications/rustyex.app/Contents/MacOS/rustyex",
      "args": ["--mcp-stdio", "--port", "47830"],
      "env": { "RUSTYEX_MCP_TOKEN": "rxmcp_..." }
    }
  }
}
```

The Settings tab fills in the real path of the program, the port and your token. The path above is the expected name inside an installed bundle and was not checked against a built bundle. The command with `--mcp-stdio` opens no window. It reads JSON-RPC lines on stdin, posts them to the running server and writes the answers to stdout. It reads the token from the environment, so it never touches the keychain. rustyex must be running with the server on. If it is not, the bridge answers each request with an error that says so.

### Claude Code

Claude Code connects over HTTP. Put the entry in `.mcp.json` of a project.

```json
{
  "mcpServers": {
    "rustyex": {
      "type": "http",
      "url": "http://127.0.0.1:47830/mcp",
      "headers": { "Authorization": "Bearer rxmcp_..." }
    }
  }
}
```

Claude Code can also start the bridge as a command. Use `claude mcp add rustyex --env RUSTYEX_MCP_TOKEN=rxmcp_... -- /Applications/rustyex.app/Contents/MacOS/rustyex --mcp-stdio --port 47830`. The Settings tab shows the HTTP form only.

Or run this command for the HTTP form.

```sh
claude mcp add --transport http rustyex http://127.0.0.1:47830/mcp --header "Authorization: Bearer rxmcp_..."
```

Do not commit a `.mcp.json` that holds the token. Use the user scope of Claude Code for it.

## Tools

The mode column shows the default. The modes are Ask every time, Always allow and Off. You set them for each tool in Settings, Integrations. An off tool does not show in the tool list and refuses calls.

| Tool | Default | What it does |
|---|---|---|
| list_spaces | Always allow | Lists spaces from the local cache. Filters by title or unread. |
| read_messages | Always allow | Reads the newest messages of a space. Loads from Webex when the cache has none. |
| search_messages | Always allow | Full text search over the cached messages. Filters by space, author and dates. |
| list_people | Always allow | Searches the Webex directory by name or email. |
| get_person | Always allow | Looks up one person by id or email. |
| list_meetings | Always allow | Lists your Webex meetings in a time range of at most 90 days. |
| get_meeting | Always allow | Reads one meeting by id. |
| list_calendar_events | Always allow | Lists events of the Mac calendar. Works only when you allowed calendar access in the Meetings view. A tool call never asks for the permission. |
| find_free_time | Always allow | Finds free slots inside working hours. |
| send_message | Ask every time | Sends a message to a space or to one person by email. Can reply in a thread. |
| schedule_meeting | Ask every time | Schedules a meeting with title, time, invitees, agenda, recurrence and an optional space. |
| update_meeting | Ask every time | Changes title, time, agenda or time zone. Moving only the start keeps the length. Invitees do not change. |
| cancel_meeting | Ask every time | Cancels a meeting or a series. |

### Free time

find_free_time subtracts three sources from the working hours of each day. The sources are your Webex meetings, all timed events of the Mac calendar and the busy times that the agent passes in `extra_busy`. Webex gives rustyex only your own meetings. The tool cannot see the calendars of other people. It lists the people that the agent names as not checked and says so in the answer. The working hours default to 09:00 to 17:00 on weekdays in the time zone of the Mac. The Webex client reads one page of at most 100 meetings. When a range has that many, the answer says that later meetings may be missing. Use a shorter range then.

## Approval

A tool in the mode Ask every time shows a dialog before it runs. The dialog names the action and lists the exact values, for example the space and the full text of a message, or the title, time and invitees of a meeting. It also has the exact arguments of the call. Deny, a click outside the dialog and Esc refuse the call. Two minutes without an answer also refuse it. The agent then gets an error that says the user denied the action or did not answer, and nothing happens in Webex. The window comes to the front when a request arrives. The dialog closes and nothing runs when the agent drops or cancels the request, when you turn the server off or change the port and when you make a new token.

Always allow runs the tool at once without a dialog. Use it with care for write tools.

## Activity log

Settings, Integrations has an Activity list. Each entry has the time, the tool, the arguments, the outcome and a short result. The outcomes are Done, Error, Denied and Off. A click opens the full arguments and the result. The log keeps the newest 300 entries in memory and ends when you quit rustyex. Clear empties it.

## Webex endpoints

The tools reuse the Webex client of rustyex. They add one endpoint, GET /meetings/{id} for get_meeting and for the before values of update_meeting and cancel_meeting. It is untested against the real API.

## Limits

1. The server answers every request on its own and keeps no session. rustyex asks you for approval in its own dialog and does not use MCP elicitation.
2. The token travels in clear text over the loopback interface. Other programs of your user account can read it from the config file of the agent. Treat it like a password.
3. Messages that a tool returns reach the agent and its provider. Turn tools off for spaces you do not want to share. There is no per space filter yet.
4. The live behavior with a real Webex account, Claude Desktop and Claude Code is not verified yet. The tests use mock Webex servers and a client over real HTTP on loopback.

## Tests

`cargo test -p rustyex-mcp` runs the tests. They cover the token check over real HTTP, the approval flow with deny, timeout, off, always allow and a dropped request, each tool against a mock Webex server and the bridge. A real client of the official SDK connects over HTTP and through the bridge, once with the handshake free lifecycle of 2026-07-28 and once with the legacy initialize handshake.
