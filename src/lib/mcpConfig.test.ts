import { describe, expect, it } from "vitest";
import {
  addActivity, argsPreview, claudeCodeCommand, claudeCodeConfig, claudeDesktopConfig, endpointUrl, maskToken, parsePort, toolMode,
} from "./mcpConfig";
import type { McpActivityEntry } from "./types";

const e = { port: 47830, token: "rxmcp_abc", exePath: "/Applications/rustyex.app/Contents/MacOS/rustyex" };

describe("config snippets", () => {
  it("builds the Claude Desktop entry with the command, the port and the token", () => {
    const cfg = JSON.parse(claudeDesktopConfig(e));
    expect(cfg.mcpServers.rustyex.command).toBe(e.exePath);
    expect(cfg.mcpServers.rustyex.args).toEqual(["--mcp-stdio", "--port", "47830"]);
    expect(cfg.mcpServers.rustyex.env.RUSTYEX_MCP_TOKEN).toBe("rxmcp_abc");
  });

  it("builds the Claude Code entry for HTTP with a bearer header", () => {
    const cfg = JSON.parse(claudeCodeConfig(e));
    expect(cfg.mcpServers.rustyex).toEqual({
      type: "http",
      url: "http://127.0.0.1:47830/mcp",
      headers: { Authorization: "Bearer rxmcp_abc" },
    });
  });

  it("builds the command of Claude Code", () => {
    expect(claudeCodeCommand(e)).toBe('claude mcp add --transport http rustyex http://127.0.0.1:47830/mcp --header "Authorization: Bearer rxmcp_abc"');
  });

  it("uses the port in the URL", () => {
    expect(endpointUrl(5000)).toBe("http://127.0.0.1:5000/mcp");
  });
});

describe("helpers", () => {
  it("masks a token but keeps the start", () => {
    const m = maskToken("rxmcp_0123456789abcdef");
    expect(m.startsWith("rxmcp_0123")).toBe(true);
    expect(m).not.toContain("abcdef");
    expect(maskToken("")).toBe("");
  });

  it("accepts only ports from 1024 to 65535", () => {
    expect(parsePort("47830")).toBe(47830);
    expect(parsePort("47821")).toBeNull();
    expect(parsePort(" 1024 ")).toBe(1024);
    expect(parsePort("65535")).toBe(65535);
    expect(parsePort("1023")).toBeNull();
    expect(parsePort("65536")).toBeNull();
    expect(parsePort("80a")).toBeNull();
    expect(parsePort("")).toBeNull();
    expect(parsePort("-5")).toBeNull();
  });

  it("gives write tools ask and read tools allow by default", () => {
    expect(toolMode(undefined, "send_message", true)).toBe("ask");
    expect(toolMode({}, "list_spaces", false)).toBe("allow");
    expect(toolMode({ send_message: "allow" }, "send_message", true)).toBe("allow");
    expect(toolMode({ send_message: "nonsense" }, "send_message", true)).toBe("ask");
    expect(toolMode({ list_spaces: "off" }, "list_spaces", false)).toBe("off");
  });

  it("cuts a long argument preview", () => {
    expect(argsPreview({ a: 1 })).toBe('{"a":1}');
    expect(argsPreview({ text: "x".repeat(500) }, 50).length).toBe(50);
    expect(argsPreview(undefined)).toBe("{}");
  });

  it("puts new activity first and keeps the newest entries", () => {
    const mk = (id: number): McpActivityEntry => ({ id, time: "t", tool: "x", arguments: {}, outcome: "ok", result: "" });
    let list: McpActivityEntry[] = [];
    for (let i = 1; i <= 5; i++) list = addActivity(list, mk(i), 3);
    expect(list.map((x) => x.id)).toEqual([5, 4, 3]);
    expect(addActivity(list, mk(4), 3).map((x) => x.id)).toEqual([4, 5, 3]);
  });
});
