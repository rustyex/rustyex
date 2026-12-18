import { describe, expect, it, vi } from "vitest";
import { base64ToBytes, bytesToBase64, createProxyXhr, encodeBody, installHttpShim, isProxiedUrl } from "./httpShim";

const b64 = (s: string) => bytesToBase64(new TextEncoder().encode(s));

/** A real class that records use. It stands for the webview XMLHttpRequest. */
function makeReal() {
  const made: any[] = [];
  class Real {
    upload: any = {};
    readyState = 0;
    status = 0;
    opened: unknown[] = [];
    headers: [string, string][] = [];
    sent: unknown = undefined;
    constructor() { made.push(this); }
    open(...a: unknown[]) { this.opened = a; }
    setRequestHeader(k: string, v: string) { this.headers.push([k, v]); }
    send(b: unknown) { this.sent = b; this.status = 200; this.readyState = 4; (this as any).onload?.({ type: "load" }); (this as any).onloadend?.({ type: "loadend" }); }
    abort() {}
    addEventListener() {}
    removeEventListener() {}
    getAllResponseHeaders() { return "real: 1\r\n"; }
    getResponseHeader() { return null; }
  }
  return { Real, made };
}

function reply(over: Record<string, unknown> = {}) {
  return { status: 200, statusText: "OK", headers: [["Content-Type", "application/json"], ["X-A", "1"]], body: b64('{"a":1}'), url: "https://conv-a.wbx2.com/x", ...over };
}

/** Sends one request through the shim and waits for load or error. */
function run(X: any, setup: (x: any) => void, body?: unknown): Promise<{ x: any; events: string[] }> {
  return new Promise((resolve) => {
    const x = new X();
    const events: string[] = [];
    for (const t of ["readystatechange", "load", "error", "timeout", "abort", "loadend"]) x["on" + t] = () => events.push(t);
    x.onloadend = () => { events.push("loadend"); resolve({ x, events }); };
    setup(x);
    x.send(body);
  });
}

describe("isProxiedUrl", () => {
  it("accepts https Webex hosts", () => {
    for (const u of ["https://conv-a.wbx2.com/a", "https://api.webex.com/a", "https://x.ciscospark.com/a?t=1", "https://f.webexcontent.com/a"]) expect(isProxiedUrl(u)).toBe(true);
  });
  it("refuses other hosts, plain http and look-alikes", () => {
    for (const u of ["http://conv-a.wbx2.com/a", "https://wbx2.com/a", "https://evilwbx2.com/a", "https://a.wbx2.com.evil.org/a", "https://example.com", "https://u:p@a.wbx2.com/", "tauri://localhost/x", "not a url"]) expect(isProxiedUrl(u)).toBe(false);
  });
  it("reads a relative url against the base", () => {
    expect(isProxiedUrl("/x", "https://a.wbx2.com/")).toBe(true);
    expect(isProxiedUrl("/x", "tauri://localhost/")).toBe(false);
  });
  it("works with the WebView2 origins on Windows", () => {
    for (const base of ["http://tauri.localhost/", "https://tauri.localhost/"]) {
      expect(isProxiedUrl("https://conv-a.wbx2.com/a", base)).toBe(true);
      expect(isProxiedUrl("/x", base)).toBe(false);
      expect(isProxiedUrl("http://tauri.localhost/assets/a.js", base)).toBe(false);
    }
  });
});

describe("base64 helpers", () => {
  it("round trip binary and large input", () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(base64ToBytes(bytesToBase64(big))).toEqual(big);
  });
  it("encodes text, buffers, blobs and forms", async () => {
    expect((await encodeBody("hé"))?.bytes).toEqual(new TextEncoder().encode("hé"));
    expect((await encodeBody(new Uint8Array([1, 2]).buffer))?.bytes).toEqual(new Uint8Array([1, 2]));
    const blob = await encodeBody(new Blob([new Uint8Array([3])], { type: "image/png" }));
    expect(blob).toEqual({ bytes: new Uint8Array([3]), contentType: "image/png" });
    const fd = new FormData();
    fd.append("a", "b");
    const form = await encodeBody(fd);
    expect(form?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(await encodeBody(null)).toBeNull();
  });
});

describe("proxy request", () => {
  it("sends a Webex request through invoke with headers and no body", async () => {
    const { Real, made } = makeReal();
    const invoke = vi.fn(async () => reply());
    const X = createProxyXhr(Real, invoke);
    const { x, events } = await run(X, (x) => {
      x.responseType = "json";
      x.open("GET", "https://conv-a.wbx2.com/conversation/api/v1/ping", true);
      x.setRequestHeader("Authorization", "Bearer t");
    });
    expect(made).toHaveLength(0);
    expect(invoke).toHaveBeenCalledTimes(1);
    const [cmd, args] = invoke.mock.calls[0] as unknown as [string, any];
    expect(cmd).toBe("sdk_http");
    expect(args.req).toEqual({ method: "GET", url: "https://conv-a.wbx2.com/conversation/api/v1/ping", headers: [["Authorization", "Bearer t"]], body: null, timeoutMs: null });
    expect(x.status).toBe(200);
    expect(x.readyState).toBe(4);
    expect(x.response).toEqual({ a: 1 });
    expect(x.getResponseHeader("x-a")).toBe("1");
    expect(x.getAllResponseHeaders()).toContain("content-type: application/json\r\n");
    expect(events).toContain("readystatechange");
    expect(events).toContain("load");
    expect(events.at(-1)).toBe("loadend");
  });

  it("returns text for the default response type", async () => {
    const X = createProxyXhr(makeReal().Real, async () => reply());
    const { x } = await run(X, (x) => x.open("GET", "https://a.wbx2.com/x"));
    expect(x.responseText).toBe('{"a":1}');
    expect(x.response).toBe('{"a":1}');
    expect(x.responseXML).toBeNull();
  });

  it("returns binary data as arraybuffer and as blob", async () => {
    const bin = bytesToBase64(new Uint8Array([0, 255, 128, 7]));
    const X = createProxyXhr(makeReal().Real, async () => reply({ body: bin, headers: [["content-type", "image/png"]] }));
    const a = await run(X, (x) => { x.responseType = "arraybuffer"; x.open("GET", "https://f.webexcontent.com/a"); });
    expect(new Uint8Array(a.x.response)).toEqual(new Uint8Array([0, 255, 128, 7]));
    expect(a.x.responseText).toBe("");
    const b = await run(X, (x) => { x.responseType = "blob"; x.open("GET", "https://f.webexcontent.com/a"); });
    expect(b.x.response.type).toBe("image/png");
    expect(b.x.response.size).toBe(4);
  });

  it("sends an upload body as base64 and adds the blob type", async () => {
    const invoke = vi.fn(async () => reply({ status: 201, body: "" }));
    const X = createProxyXhr(makeReal().Real, invoke);
    const { x } = await run(X, (x) => { x.open("PUT", "https://f.webexcontent.com/up"); }, new Blob([new Uint8Array([1, 2, 3])], { type: "application/octet-stream" }));
    const args = (invoke.mock.calls[0] as unknown as [string, any])[1];
    expect(args.req.method).toBe("PUT");
    expect(base64ToBytes(args.req.body)).toEqual(new Uint8Array([1, 2, 3]));
    expect(args.req.headers).toContainEqual(["Content-Type", "application/octet-stream"]);
    expect(x.status).toBe(201);
  });

  it("keeps an error status as a normal response", async () => {
    const X = createProxyXhr(makeReal().Real, async () => reply({ status: 400, body: "" }));
    const { x, events } = await run(X, (x) => x.open("GET", "https://a.wbx2.com/x"));
    expect(x.status).toBe(400);
    expect(events).toContain("load");
    expect(events).not.toContain("error");
  });

  it("fires error for a network failure and timeout for a timeout", async () => {
    const e1 = await run(createProxyXhr(makeReal().Real, async () => { throw "network error: x"; }), (x) => x.open("GET", "https://a.wbx2.com/x"));
    expect(e1.events).toContain("error");
    expect(e1.x.status).toBe(0);
    expect(e1.x.readyState).toBe(4);
    const e2 = await run(createProxyXhr(makeReal().Real, async () => { throw "timeout"; }), (x) => { x.timeout = 50; x.open("GET", "https://a.wbx2.com/x"); });
    expect(e2.events).toContain("timeout");
  });

  it("passes the timeout to Rust and ignores a result after abort", async () => {
    let release: (v: unknown) => void = () => {};
    const invoke = vi.fn(() => new Promise((r) => { release = r; }));
    const X = createProxyXhr(makeReal().Real, invoke as any);
    const x = new X();
    const events: string[] = [];
    x.onabort = () => events.push("abort");
    x.onload = () => events.push("load");
    x.timeout = 4000;
    x.open("GET", "https://a.wbx2.com/x");
    x.send();
    await Promise.resolve();
    x.abort();
    release(reply());
    await new Promise((r) => setTimeout(r, 5));
    expect((invoke.mock.calls[0] as any)[1].req.timeoutMs).toBe(4000);
    expect(events).toEqual(["abort"]);
  });
});

describe("requests that stay in the webview", () => {
  it("goes to the real class for other hosts and never calls invoke", async () => {
    const { Real, made } = makeReal();
    const invoke = vi.fn();
    const X = createProxyXhr(Real, invoke);
    const { x } = await run(X, (x) => { x.responseType = "json"; x.timeout = 9; x.open("GET", "https://example.com/a", true); x.setRequestHeader("A", "b"); });
    expect(invoke).not.toHaveBeenCalled();
    expect(made).toHaveLength(1);
    expect(made[0].opened[1]).toBe("https://example.com/a");
    expect(made[0].headers).toEqual([["A", "b"]]);
    expect(made[0].responseType).toBe("json");
    expect(made[0].timeout).toBe(9);
    expect(x.status).toBe(200);
    expect(x.getAllResponseHeaders()).toBe("real: 1\r\n");
  });
});

describe("installHttpShim", () => {
  it("replaces the class once and restores it", () => {
    const { Real } = makeReal();
    const target: any = { XMLHttpRequest: Real };
    const restore = installHttpShim(vi.fn(), target);
    const installed = target.XMLHttpRequest;
    expect(installed).not.toBe(Real);
    const again = installHttpShim(vi.fn(), target);
    expect(target.XMLHttpRequest).toBe(installed);
    again();
    expect(target.XMLHttpRequest).toBe(installed);
    restore();
    expect(target.XMLHttpRequest).toBe(Real);
  });
  it("does nothing without an XMLHttpRequest", () => {
    const target: any = {};
    installHttpShim(vi.fn(), target);
    expect(target.XMLHttpRequest).toBeUndefined();
  });
});
