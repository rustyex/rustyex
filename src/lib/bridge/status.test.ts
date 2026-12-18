import { beforeEach, describe, expect, it } from "vitest";
import {
  SDK_FEATURES, diagnosticsReport, featureState, reasonOf, reportFail, reportOk, resetStatus,
  sanitizeReason, seedStatus, statusEmpty, statusSnapshot, subscribe,
} from "./status";
import { socketStatusOf } from "./wsShim";

beforeEach(() => resetStatus());

describe("sanitizeReason", () => {
  it("cuts at bearer and masks tokens, links and addresses", () => {
    expect(sanitizeReason("401 Bearer abc.def")).toBe("401");
    expect(sanitizeReason("failed at https://x.example/a?t=1")).toBe("failed at <url>");
    expect(sanitizeReason("mail a.b@c.de now")).toBe("mail <email> now");
    expect(sanitizeReason("id Y2lzY29zcGFyazovL3VzL1JPT00vYWJj")).toBe("id <id>");
  });
  it("caps the length", () => {
    expect(sanitizeReason("word ".repeat(40)).length).toBeLessThanOrEqual(80);
  });
});

describe("reasonOf", () => {
  it("keeps the error name and the status but not the message", () => {
    const e = Object.assign(new Error("secret message text"), { name: "WebexHttpError", statusCode: 429 });
    const r = reasonOf("Could not read", e);
    expect(r).toBe("Could not read WebexHttpError HTTP 429");
    expect(r).not.toContain("secret");
  });
  it("works without an error and with a plain string", () => {
    expect(reasonOf("No result")).toBe("No result");
    expect(reasonOf("No result", "some text with a token")).toBe("No result");
    expect(reasonOf("Step", { name: "text with spaces abc", status: 0 })).toBe("Step");
    expect(reasonOf("Step", { name: "Error", status: "404" })).toBe("Step Error HTTP 404");
  });

  it("drops a name that is not an error class name", () => {
    expect(reasonOf("Step", { name: "JaneDoe", status: 403 })).toBe("Step HTTP 403");
    expect(reasonOf("Step", { name: "secretToken123" })).toBe("Step");
    expect(reasonOf("Step", { name: "AbortError" })).toBe("Step AbortError");
    expect(reasonOf("Step", { name: "DOMException" })).toBe("Step DOMException");
    expect(reasonOf("Step", { name: "TooManyRequests", statusCode: 429 })).toBe("Step TooManyRequests HTTP 429");
  });
});

describe("store", () => {
  it("records success and failure with times", () => {
    reportOk("reactions", 1000);
    reportFail("reactions", "Could not send", { name: "TypeError" }, 2000);
    const r = statusSnapshot().reactions;
    expect(r).toEqual({ okAt: 1000, failAt: 2000, reason: "Could not send TypeError", fails: 1, last: "fail" });
  });
  it("keeps the order of two reports in the same ms", () => {
    reportFail("avatars", "x", undefined, 7);
    reportOk("avatars", 7);
    expect(featureState(statusSnapshot().avatars, { sdk: true, bridge: true })).toBe("active");
    reportFail("avatars", "x", undefined, 7);
    expect(featureState(statusSnapshot().avatars, { sdk: true, bridge: true })).toBe("failed");
    expect(statusSnapshot().live.okAt).toBeNull();
  });
  it("tells subscribers at once and after each change", () => {
    const seen: number[] = [];
    const stop = subscribe((s) => seen.push(s.favorites.fails));
    reportFail("favorites", "x", undefined, 1);
    stop();
    reportFail("favorites", "x", undefined, 2);
    expect(seen).toEqual([0, 1]);
  });
  it("seeds demo records and knows when it is empty", () => {
    expect(statusEmpty()).toBe(true);
    seedStatus({ live: { okAt: 5 } });
    expect(statusEmpty()).toBe(false);
    expect(statusSnapshot().live.okAt).toBe(5);
  });
});

describe("featureState", () => {
  const env = { sdk: true, bridge: true };
  it("shows the setting and the SDK first", () => {
    const r = { okAt: null, failAt: 1, reason: "x", fails: 1 };
    expect(featureState(r, { sdk: false, bridge: true })).toBe("unavailable");
    expect(featureState(r, { sdk: true, bridge: false })).toBe("off");
  });
  it("fails only when the failure is newer than the success", () => {
    expect(featureState({ okAt: null, failAt: null, reason: null, fails: 0 }, env)).toBe("idle");
    expect(featureState({ okAt: 5, failAt: 3, reason: "x", fails: 1 }, env)).toBe("active");
    expect(featureState({ okAt: 3, failAt: 5, reason: "x", fails: 1 }, env)).toBe("failed");
    expect(featureState({ okAt: null, failAt: 5, reason: "x", fails: 1 }, env)).toBe("failed");
  });
});

describe("socketStatusOf", () => {
  it("reads open, failed and unusual close lines without the host", () => {
    expect(socketStatusOf("[sdkws] rust open host=mercury.example")).toEqual({ ok: true });
    expect(socketStatusOf("[sdkws] native failed host=mercury.example code=1006")).toEqual({ ok: false, stage: "The socket failed with code 1006" });
    expect(socketStatusOf("[sdkws] rust closed host=h code=4401 why")).toEqual({ ok: false, stage: "The socket closed with code 4401" });
    expect(socketStatusOf("[sdkws] rust closed host=h code=1000")).toBeNull();
    expect(socketStatusOf("[sdkws] rust connecting host=h")).toBeNull();
    expect(socketStatusOf("other line")).toBeNull();
  });
});

describe("diagnosticsReport", () => {
  it("lists every feature and no personal data", () => {
    reportOk("avatars", Date.UTC(2026, 0, 1, 9, 0, 0));
    reportFail("serverSearch", "Search failed https://u.example/q?text=hello", { name: "Error", status: 500 }, Date.UTC(2026, 0, 1, 9, 5, 0));
    const text = diagnosticsReport(statusSnapshot(), { sdk: true, bridge: true, version: "0.1.0", os: "macos", demo: false, now: Date.UTC(2026, 0, 1, 10) });
    for (const f of SDK_FEATURES) expect(text).toContain(f.label + ": ");
    expect(text).toContain("Space avatars: Active. Last success 2026-01-01T09:00:00Z.");
    expect(text).toContain("Server search: Failed.");
    expect(text).toContain("HTTP 500");
    expect(text).not.toContain("hello");
    expect(text).not.toContain("u.example");
  });
});
