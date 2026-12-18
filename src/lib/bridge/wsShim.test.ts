import { describe, expect, it, vi } from "vitest";
import { closeAllRustSockets, createShimWebSocket, installWsShim, isProxiedWsUrl, logHost, RustSocket, tauriTransport, type WsEvent, type WsTransport } from "./wsShim";

/** A fake webview socket that records what it gets. */
class FakeNative {
  static made: FakeNative[] = [];
  listeners = new Map<string, ((e: unknown) => void)[]>();
  constructor(public url: string, public protocols?: string | string[]) { FakeNative.made.push(this); }
  addEventListener(t: string, f: (e: unknown) => void) { this.listeners.set(t, [...(this.listeners.get(t) ?? []), f]); }
  fire(t: string, e: unknown = {}) { for (const f of this.listeners.get(t) ?? []) f(e); }
}

/** A fake Rust side. It records the commands and lets the test push events. */
function fakeTransport() {
  const calls: { cmd: string; args: Record<string, unknown> }[] = [];
  const subs = new Map<string, (e: WsEvent) => void>();
  const transport: WsTransport = {
    invoke: vi.fn(async (cmd: string, args?: Record<string, unknown>) => { calls.push({ cmd, args: args ?? {} }); return null; }),
    subscribe: (id, fn) => { subs.set(id, fn); return () => subs.delete(id); },
    ready: async () => {},
  };
  const push = (e: Omit<WsEvent, "id">) => { for (const [id, fn] of subs) fn({ id, ...e }); };
  return { transport, calls, subs, push };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const URL_WITH_TOKEN = "wss://mercury-connection-a.wbx2.com/v1/apps/wx2/registrations/abc/messages?token=SECRET";

describe("isProxiedWsUrl", () => {
  it("takes wss on Webex hosts only", () => {
    expect(isProxiedWsUrl(URL_WITH_TOKEN)).toBe(true);
    expect(isProxiedWsUrl("wss://X.WEBEX.COM/a")).toBe(true);
    expect(isProxiedWsUrl("ws://mercury.wbx2.com/a")).toBe(false);
    expect(isProxiedWsUrl("https://mercury.wbx2.com/a")).toBe(false);
    expect(isProxiedWsUrl("wss://wbx2.com/a")).toBe(false);
    expect(isProxiedWsUrl("wss://a.wbx2.com.evil.org/a")).toBe(false);
    expect(isProxiedWsUrl("wss://u:p@a.wbx2.com/a")).toBe(false);
    expect(isProxiedWsUrl("ws://localhost:1420/")).toBe(false);
    expect(isProxiedWsUrl("not a url")).toBe(false);
  });

  it("logs the host only", () => {
    expect(logHost(URL_WITH_TOKEN)).toBe("mercury-connection-a.wbx2.com");
    expect(logHost("nope")).toBe("unknown");
  });
});

describe("createShimWebSocket", () => {
  it("passes other urls to the real class", () => {
    FakeNative.made = [];
    const log = vi.fn();
    const Shim = createShimWebSocket(FakeNative, fakeTransport().transport, log);
    const ws = new Shim("ws://localhost:1420/hmr", ["vite-hmr"]);
    expect(ws).toBeInstanceOf(FakeNative);
    expect(FakeNative.made[0].protocols).toEqual(["vite-hmr"]);
    expect(log).not.toHaveBeenCalled();
  });

  it("logs the webview socket and switches to Rust after a close before open", async () => {
    FakeNative.made = [];
    const lines: string[] = [];
    const fake = fakeTransport();
    const Shim = createShimWebSocket(FakeNative, fake.transport, (m) => lines.push(m));
    const first = new Shim(URL_WITH_TOKEN, []);
    expect(first).toBeInstanceOf(FakeNative);
    FakeNative.made[0].fire("close", { code: 1006 });
    expect(Shim.viaRust).toBe(true);
    const second = new Shim(URL_WITH_TOKEN, []);
    expect(second).toBeInstanceOf(RustSocket);
    expect(second instanceof Shim).toBe(true);
    expect(first instanceof Shim).toBe(true);
    await flush();
    expect(fake.calls[0].cmd).toBe("sdk_ws_open");
    expect(fake.calls[0].args.url).toBe(URL_WITH_TOKEN);
    expect(lines[0]).toBe("[sdkws] native connecting host=mercury-connection-a.wbx2.com");
    expect(lines[1]).toContain("native failed host=mercury-connection-a.wbx2.com code=1006");
    expect(lines.join("\n")).not.toMatch(/SECRET|\?|registrations/);
  });

  it("never switches once a webview socket opened", () => {
    FakeNative.made = [];
    const lines: string[] = [];
    const Shim = createShimWebSocket(FakeNative, fakeTransport().transport, (m) => lines.push(m));
    new Shim(URL_WITH_TOKEN);
    FakeNative.made[0].fire("open");
    new Shim(URL_WITH_TOKEN);
    FakeNative.made[1].fire("close", { code: 1006 });
    expect(Shim.viaRust).toBe(false);
    expect(new Shim(URL_WITH_TOKEN)).toBeInstanceOf(FakeNative);
  });

  it("alternates between the paths while both fail before open", async () => {
    FakeNative.made = [];
    const lines: string[] = [];
    const fake = fakeTransport();
    const Shim = createShimWebSocket(FakeNative, fake.transport, (m) => lines.push(m));
    new Shim(URL_WITH_TOKEN);
    FakeNative.made[0].fire("close", { code: 1006 });
    const rust = new Shim(URL_WITH_TOKEN);
    expect(rust).toBeInstanceOf(RustSocket);
    await flush();
    fake.push({ kind: "error", data: "network error" });
    fake.push({ kind: "close", code: 1006 });
    expect(Shim.viaRust).toBe(false);
    expect(new Shim(URL_WITH_TOKEN)).toBeInstanceOf(FakeNative);
    expect(lines).toContain("[sdkws] next sockets open in Rust because the webview socket failed");
    expect(lines).toContain("[sdkws] next sockets open in the webview because the Rust socket failed");
  });

  it("keeps the webview socket when it opens", () => {
    FakeNative.made = [];
    const lines: string[] = [];
    const Shim = createShimWebSocket(FakeNative, fakeTransport().transport, (m) => lines.push(m));
    new Shim(URL_WITH_TOKEN);
    const n = FakeNative.made[0];
    n.fire("open");
    n.fire("message");
    n.fire("message");
    n.fire("close", { code: 4000 });
    expect(Shim.viaRust).toBe(false);
    expect(lines).toEqual([
      "[sdkws] native connecting host=mercury-connection-a.wbx2.com",
      "[sdkws] native open host=mercury-connection-a.wbx2.com",
      "[sdkws] native first frame host=mercury-connection-a.wbx2.com",
      "[sdkws] native closed host=mercury-connection-a.wbx2.com code=4000",
    ]);
  });

  it("installs once and restores the old class", () => {
    const target: Record<string, unknown> = { WebSocket: FakeNative };
    const undo = installWsShim(fakeTransport().transport, () => {}, target);
    const shim = target.WebSocket;
    expect(shim).not.toBe(FakeNative);
    installWsShim(fakeTransport().transport, () => {}, target);
    expect(target.WebSocket).toBe(shim);
    undo();
    expect(target.WebSocket).toBe(FakeNative);
  });
});

describe("RustSocket", () => {
  it("relays open, frames and the close code like a WebSocket", async () => {
    const fake = fakeTransport();
    const lines: string[] = [];
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, (m) => lines.push(m));
    ws.binaryType = "arraybuffer";
    const seen: unknown[] = [];
    ws.onopen = () => seen.push("open");
    ws.onmessage = (e: { data: unknown }) => seen.push(e.data);
    ws.onclose = (e: { code: number; reason: string; wasClean: boolean }) => seen.push([e.code, e.reason, e.wasClean]);
    expect(ws.readyState).toBe(RustSocket.CONNECTING);
    expect(() => ws.send("x")).toThrow();
    await flush();
    fake.push({ kind: "open", data: "" });
    expect(ws.readyState).toBe(RustSocket.OPEN);
    ws.send('{"type":"authorization"}');
    ws.send(new Uint8Array([1, 2, 3]));
    fake.push({ kind: "text", data: '{"data":{}}' });
    fake.push({ kind: "binary", data: "AQID" });
    fake.push({ kind: "close", code: 4401, reason: "auth" });
    expect(seen[0]).toBe("open");
    expect(seen[1]).toBe('{"data":{}}');
    expect(new Uint8Array(seen[2] as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(seen[3]).toEqual([4401, "auth", true]);
    expect(ws.readyState).toBe(RustSocket.CLOSED);
    expect(fake.subs.size).toBe(0);
    await flush();
    const sends = fake.calls.filter((c) => c.cmd === "sdk_ws_send").map((c) => c.args);
    expect(sends[0].text).toBe('{"type":"authorization"}');
    expect(sends[1].binary).toBe("AQID");
    expect(lines).toEqual([
      "[sdkws] rust connecting host=mercury-connection-a.wbx2.com",
      "[sdkws] rust open host=mercury-connection-a.wbx2.com",
      "[sdkws] rust first frame host=mercury-connection-a.wbx2.com",
      "[sdkws] rust closed host=mercury-connection-a.wbx2.com code=4401",
    ]);
  });

  it("reports a failed handshake with the reason and 1006", async () => {
    const fake = fakeTransport();
    const lines: string[] = [];
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, (m) => lines.push(m));
    const codes: number[] = [];
    let errors = 0;
    ws.addEventListener("error", () => errors++);
    ws.addEventListener("close", (e: { code: number }) => codes.push(e.code));
    await flush();
    fake.push({ kind: "error", data: "http 400" });
    fake.push({ kind: "close", code: 1006, reason: "" });
    expect(errors).toBe(1);
    expect(codes).toEqual([1006]);
    expect(lines[1]).toBe("[sdkws] rust failed host=mercury-connection-a.wbx2.com code=1006 reason=http 400");
  });

  it("closes with 1006 when the open command fails", async () => {
    const fake = fakeTransport();
    fake.transport.invoke = vi.fn(async () => { throw new Error("host not allowed"); });
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, () => {});
    const codes: number[] = [];
    ws.onclose = (e: { code: number }) => codes.push(e.code);
    await flush();
    expect(codes).toEqual([1006]);
  });

  it("sends close after the open command returned", async () => {
    const fake = fakeTransport();
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, () => {});
    await flush();
    fake.push({ kind: "open" });
    ws.close(3050, "Done");
    expect(ws.readyState).toBe(RustSocket.CLOSING);
    await flush();
    expect(fake.calls.at(-1)).toEqual({ cmd: "sdk_ws_close", args: expect.objectContaining({ code: 3050, reason: "Done" }) });
    ws.close();
    await flush();
    expect(fake.calls.filter((c) => c.cmd === "sdk_ws_close")).toHaveLength(1);
  });

  it("keeps frames and the close in call order and drops frames before open", async () => {
    const fake = fakeTransport();
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, () => {});
    const got: unknown[] = [];
    ws.onmessage = (e: { data: unknown }) => got.push(e.data);
    await flush();
    fake.push({ kind: "text", data: "early" });
    fake.push({ kind: "open" });
    ws.send(new Blob([new Uint8Array([9])]));
    ws.send("after");
    ws.close(1000, "Done");
    await new Promise((r) => setTimeout(r, 20));
    const order = fake.calls.filter((c) => c.cmd !== "sdk_ws_open").map((c) => c.args.binary ?? c.args.text ?? c.cmd);
    expect(order).toEqual(["CQ==", "after", "sdk_ws_close"]);
    expect(got).toEqual([]);
  });

  it("closes all Rust sockets of the page", async () => {
    const fake = fakeTransport();
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, () => {});
    await flush();
    fake.push({ kind: "open" });
    closeAllRustSockets();
    await flush();
    expect(ws.readyState).toBe(RustSocket.CLOSING);
    expect(fake.calls.some((c) => c.cmd === "sdk_ws_close")).toBe(true);
  });

  it("does not open in Rust when the SDK closed it first", async () => {
    const fake = fakeTransport();
    const ws = new RustSocket(URL_WITH_TOKEN, [], fake.transport, () => {});
    const codes: number[] = [];
    ws.onclose = (e: { code: number }) => codes.push(e.code);
    ws.close(1000, "Done");
    await flush();
    expect(fake.calls.some((c) => c.cmd === "sdk_ws_open")).toBe(false);
    expect(codes).toEqual([1006]);
  });
});

describe("tauriTransport", () => {
  it("listens once and routes events by id", async () => {
    let handler: ((e: { payload: WsEvent }) => void) | null = null;
    const listen = vi.fn(async (_: string, fn: (e: { payload: WsEvent }) => void) => { handler = fn; return () => {}; });
    const t = tauriTransport(async () => null, listen);
    await t.ready();
    await t.ready();
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls[0][0]).toBe("sdk-ws");
    const a: WsEvent[] = [];
    const off = t.subscribe("a", (e) => a.push(e));
    handler!({ payload: { id: "a", kind: "open" } });
    handler!({ payload: { id: "b", kind: "open" } });
    off();
    handler!({ payload: { id: "a", kind: "text", data: "x" } });
    expect(a).toEqual([{ id: "a", kind: "open" }]);
  });
});
