import { describe, expect, it } from "vitest";
import { buildLink, mergeDraft, parseDeepLink, safeMeetingLink } from "./deepLink";

describe("parseDeepLink", () => {
  it("opens a space", () => {
    expect(parseDeepLink("rustyex://space/Y2lzY29zcGFyazovL3VzL1JPT00v")).toEqual({ kind: "space", roomId: "Y2lzY29zcGFyazovL3VzL1JPT00v" });
    expect(parseDeepLink("rustyex://space?id=r-1")).toEqual({ kind: "space", roomId: "r-1" });
    expect(parseDeepLink("rustyex://space")).toBeNull();
  });
  it("opens a person by email or id", () => {
    expect(parseDeepLink("rustyex://person?email=jo%40example.com")).toEqual({ kind: "person", email: "jo@example.com", personId: null });
    expect(parseDeepLink("rustyex://person/u-7")).toEqual({ kind: "person", email: null, personId: "u-7" });
    expect(parseDeepLink("rustyex://person?email=nobody")).toBeNull();
  });
  it("fills the draft of a space and never carries a send flag", () => {
    const r = parseDeepLink("rustyex://compose?space=r-1&text=Hello%20team&send=1");
    expect(r).toEqual({ kind: "compose", roomId: "r-1", text: "Hello team" });
    expect(r).not.toHaveProperty("send");
    expect(parseDeepLink("rustyex://compose?text=hi")).toBeNull();
  });
  it("joins https meeting links only", () => {
    expect(parseDeepLink("rustyex://join?link=https%3A%2F%2Fexample.webex.com%2Fmeet%2Fa&title=Standup")).toEqual({ kind: "join", link: "https://example.webex.com/meet/a", title: "Standup" });
    expect(parseDeepLink("rustyex://join?link=http%3A%2F%2Fexample.webex.com%2Fa")).toBeNull();
    expect(parseDeepLink("rustyex://join?link=javascript%3Aalert(1)")).toBeNull();
    expect(parseDeepLink("rustyex://join?link=file%3A%2F%2F%2Fetc%2Fpasswd")).toBeNull();
  });
  it("searches", () => {
    expect(parseDeepLink("rustyex://search?q=budget%20review")).toEqual({ kind: "search", query: "budget review" });
    expect(parseDeepLink("rustyex://search?q=%20")).toBeNull();
  });
  it("rejects other schemes, other routes and broken text", () => {
    expect(parseDeepLink("https://example.com/space/r-1")).toBeNull();
    expect(parseDeepLink("rustyex://delete?space=r-1")).toBeNull();
    expect(parseDeepLink("rustyex://space/%E0%A4%A")).toBeNull();
    expect(parseDeepLink("not a url")).toBeNull();
    expect(parseDeepLink("rustyex://space/" + "a".repeat(9000))).toBeNull();
  });
  it("cuts long text and drops control characters", () => {
    const r = parseDeepLink("rustyex://compose?space=r-1&text=" + encodeURIComponent("a\x00b" + "x".repeat(5000)));
    expect(r?.kind === "compose" && r.text.length).toBe(4000);
    expect(r?.kind === "compose" && r.text.startsWith("ab")).toBe(true);
  });
  it("round trips built links", () => {
    for (const route of [
      { kind: "space", roomId: "a/b=c" },
      { kind: "compose", roomId: "r-1", text: "Hi & bye, 100%" },
      { kind: "search", query: "from:alex in:Design" },
    ] as const) expect(parseDeepLink(buildLink(route))).toEqual(route);
  });
});

describe("mergeDraft and safeMeetingLink", () => {
  it("fills an empty draft and appends to a used one", () => {
    expect(mergeDraft("", "Hi")).toBe("Hi");
    expect(mergeDraft("  ", "Hi")).toBe("Hi");
    expect(mergeDraft("First", "Hi")).toBe("First\nHi");
    expect(mergeDraft("First", "")).toBe("First");
  });
  it("blocks links with a login or without a dot host", () => {
    expect(safeMeetingLink("https://user:pw@example.com/a")).toBeNull();
    expect(safeMeetingLink("https://localhost/a")).toBeNull();
    expect(safeMeetingLink("https://a.webex.com/m")).toBe("https://a.webex.com/m");
  });
});
