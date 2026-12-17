import { describe, expect, it } from "vitest";
import { firstPreviewLink, isPrivateHost } from "./linkPreview";

describe("isPrivateHost", () => {
  it("flags local and private hosts", () => {
    for (const h of ["localhost", "127.0.0.1", "10.0.0.4", "192.168.1.9", "172.20.1.1", "169.254.0.1", "100.64.0.1", "nas.local", "intranet", "[::1]", "fe80::1", "0.0.0.0"]) expect(isPrivateHost(h), h).toBe(true);
  });
  it("accepts public hosts", () => {
    for (const h of ["example.com", "www.example.org", "8.8.8.8", "172.32.0.1"]) expect(isPrivateHost(h), h).toBe(false);
  });
});

describe("firstPreviewLink", () => {
  it("finds the first link and trims the end", () => {
    expect(firstPreviewLink("See https://example.com/a, then more")).toBe("https://example.com/a");
    expect(firstPreviewLink("(https://example.com/x)")).toBe("https://example.com/x");
  });
  it("finds the target of a markdown link", () => {
    expect(firstPreviewLink("[doc](https://example.com/design) here")).toBe("https://example.com/design");
  });
  it("skips private links and takes the next one", () => {
    expect(firstPreviewLink("http://192.168.1.1/admin and https://example.com")).toBe("https://example.com/");
  });
  it("skips links with a password", () => {
    expect(firstPreviewLink("https://user:pw@example.com/")).toBeNull();
  });
  it("gives null without a link", () => expect(firstPreviewLink("no link here")).toBeNull());
});
