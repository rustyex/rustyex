import { describe, expect, it } from "vitest";
import { messageLinkText } from "./messageLink";

const link = "webexteams://im?space=0a1b2c3d-0000-4000-8000-123456789abc";

describe("copy link to message", () => {
  it("puts the quote above the space link", () => {
    expect(messageLinkText(link, "Ship it")).toBe("> Ship it\n" + link);
  });
  it("flattens lines and cuts long text", () => {
    const out = messageLinkText(link, "a\n\nb " + "x".repeat(300));
    expect(out.split("\n")).toHaveLength(2);
    expect(out.startsWith("> a b ")).toBe(true);
    expect(out.split("\n")[0].length).toBeLessThanOrEqual(202);
  });
  it("copies only the link for a message without text", () => {
    expect(messageLinkText(link, "  ")).toBe(link);
  });
});
