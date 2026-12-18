// The websocket of the Webex JS SDK. The SDK opens its Mercury socket with the global WebSocket
// class. The webview adds the Origin of the app to the handshake, and Webex may refuse it as it
// refuses HTTPS requests with that Origin. The shim replaces the global class. A wss socket to a
// Webex host first uses the webview socket. When that socket closes before it opens, later sockets
// open in Rust through the Tauri command sdk_ws_open, which sends no Origin. Every other url uses
// the real class. The shim writes connect, failure and close lines to the UI log with the host only.
// It never logs the url query or frames, because they can hold the access token.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { PROXY_SUFFIXES, base64ToBytes, bytesToBase64 } from "./httpShim";
import { reportFail, reportOk } from "./status";

type Any = any;
export type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
export type Log = (msg: string) => void;

/** One event from Rust. The kind is open, text, binary, error or close. */
export interface WsEvent { id: string; kind: string; data?: string; code?: number; reason?: string }

/** The link to Rust. Tests replace it. */
export interface WsTransport {
  invoke: Invoke;
  /** Calls the handler for each event of this id. Returns a function that stops it. */
  subscribe(id: string, fn: (e: WsEvent) => void): () => void;
  /** Resolves when events can arrive. */
  ready(): Promise<void>;
}

const MARK = Symbol.for("rustyex.wsShim");
const CONNECTING = 0, OPEN = 1, CLOSING = 2, CLOSED = 3;

/** True for a wss url on a Webex host. Rust checks the same list. */
export function isProxiedWsUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "wss:" || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    return PROXY_SUFFIXES.some((s) => h.endsWith(s) && h.length > s.length);
  } catch {
    return false;
  }
}

/** The host of a url for the log. Never the path or the query. */
export function logHost(url: string): string {
  try { return new URL(url).hostname; } catch { return "unknown"; }
}

/** The Rust sockets of this page. They close when the page goes away. */
const live = new Set<RustSocket>();

/** Closes every Rust socket of this page. Rust also closes a socket after two minutes without a command. */
export function closeAllRustSockets(): void {
  for (const s of [...live]) s.close(1000, "Done");
}

let counter = 0;
function newId(): string {
  counter += 1;
  const rnd = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return "ws" + counter + "-" + rnd;
}

/** A WebSocket that lives in Rust. It has the parts of the WebSocket API that the SDK uses. */
export class RustSocket {
  static readonly CONNECTING = CONNECTING;
  static readonly OPEN = OPEN;
  static readonly CLOSING = CLOSING;
  static readonly CLOSED = CLOSED;
  readonly CONNECTING = CONNECTING;
  readonly OPEN = OPEN;
  readonly CLOSING = CLOSING;
  readonly CLOSED = CLOSED;

  onopen: Any = null;
  onmessage: Any = null;
  onclose: Any = null;
  onerror: Any = null;
  binaryType: "arraybuffer" | "blob" = "blob";
  readonly url: string;
  readonly extensions = "";
  readonly bufferedAmount = 0;
  protocol = "";
  readyState = CONNECTING;

  private readonly id = newId();
  private readonly host: string;
  private listeners = new Map<string, Set<Any>>();
  private unsubscribe: (() => void) | null = null;
  private gotFrame = false;
  private opened = false;
  private failure = "";
  /** Sends and the close run in order. The chain starts with the open command, so Rust knows the id. */
  private queue: Promise<void>;

  /** Runs when the socket closes before it opened. */
  onFailBeforeOpen: (() => void) | null = null;

  constructor(url: string, protocols: string | string[] | undefined, private transport: WsTransport, private log: Log) {
    this.url = url;
    this.host = logHost(url);
    const list = protocols == null ? [] : Array.isArray(protocols) ? protocols : [protocols];
    this.log("[sdkws] rust connecting host=" + this.host);
    this.queue = this.start(list);
    live.add(this);
  }

  private async start(protocols: string[]): Promise<void> {
    try {
      await this.transport.ready();
      this.unsubscribe = this.transport.subscribe(this.id, (e) => this.handle(e));
      if (this.readyState !== CONNECTING) {
        // The SDK closed the socket before it started.
        this.handle({ id: this.id, kind: "close", code: 1006, reason: "" });
        return;
      }
      await this.transport.invoke("sdk_ws_open", { id: this.id, url: this.url, protocols });
    } catch (e) {
      this.failure = String((e as Any)?.message ?? e).slice(0, 80);
      this.handle({ id: this.id, kind: "error" });
      this.handle({ id: this.id, kind: "close", code: 1006, reason: "" });
    }
  }

  private handle(e: WsEvent): void {
    if (this.readyState === CLOSED) return;
    switch (e.kind) {
      case "open":
        if (this.readyState === CLOSING) return; // Rust gets the close and reports it.
        if (this.readyState !== CONNECTING) return;
        this.readyState = OPEN;
        this.opened = true;
        this.protocol = e.data ?? "";
        this.log("[sdkws] rust open host=" + this.host);
        this.emit("open", {});
        break;
      case "text":
      case "binary": {
        if (!this.opened || this.readyState === CLOSED) return;
        if (!this.gotFrame) { this.gotFrame = true; this.log("[sdkws] rust first frame host=" + this.host); }
        let data: Any = e.data ?? "";
        if (e.kind === "binary") {
          const bytes = base64ToBytes(data);
          data = this.binaryType === "arraybuffer"
            ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
            : new Blob([bytes as BlobPart]);
        }
        this.emit("message", { data });
        break;
      }
      case "error":
        if (e.data) this.failure = e.data.slice(0, 80);
        this.emit("error", {});
        break;
      case "close": {
        this.readyState = CLOSED;
        live.delete(this);
        this.unsubscribe?.();
        this.unsubscribe = null;
        const code = e.code ?? 1006;
        const why = this.failure ? " reason=" + this.failure : "";
        this.log((this.opened ? "[sdkws] rust closed host=" : "[sdkws] rust failed host=") + this.host + " code=" + code + why);
        if (!this.opened) this.onFailBeforeOpen?.();
        this.emit("close", { code, reason: e.reason ?? "", wasClean: code !== 1006 });
        break;
      }
    }
  }

  send(data: Any): void {
    if (this.readyState === CONNECTING) throw new DOMException("The socket is still connecting", "InvalidStateError");
    if (this.readyState !== OPEN) return;
    const id = this.id;
    const frame: Promise<Record<string, unknown>> =
      typeof data === "string" ? Promise.resolve({ id, text: data })
      : data instanceof ArrayBuffer ? Promise.resolve({ id, binary: bytesToBase64(new Uint8Array(data)) })
      : ArrayBuffer.isView(data) ? Promise.resolve({ id, binary: bytesToBase64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) })
      : typeof Blob !== "undefined" && data instanceof Blob ? data.arrayBuffer().then((b) => ({ id, binary: bytesToBase64(new Uint8Array(b)) }))
      : Promise.resolve({ id, text: String(data) });
    // One chain keeps the frames and the close in the order of the calls.
    this.queue = this.queue.then(() => frame).then((args) => this.transport.invoke("sdk_ws_send", args)).then(() => {}, () => {});
  }

  close(code?: number, reason?: string): void {
    if (this.readyState === CLOSING || this.readyState === CLOSED) return;
    this.readyState = CLOSING;
    this.queue = this.queue
      .then(() => this.transport.invoke("sdk_ws_close", { id: this.id, code: code ?? null, reason: reason ?? null }))
      .then(() => {}, () => {});
  }

  addEventListener(type: string, fn: Any): void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn);
  }
  removeEventListener(type: string, fn: Any): void { this.listeners.get(type)?.delete(fn); }
  dispatchEvent(): boolean { return true; }

  private emit(type: string, extra: Record<string, unknown>): void {
    const ev = { type, target: this, currentTarget: this, ...extra };
    try { (this as Any)["on" + type]?.call(this, ev); } catch { /* a handler error must not stop the socket */ }
    for (const l of this.listeners.get(type) ?? []) {
      try { typeof l === "function" ? l.call(this, ev) : l?.handleEvent?.(ev); } catch { /* same */ }
    }
  }
}

/** Adds log lines to a webview socket. A close before open calls onFail. */
function watchNative(ws: Any, url: string, log: Log, onOpen: () => void, onFail: () => void): void {
  const host = logHost(url);
  let opened = false;
  let gotFrame = false;
  log("[sdkws] native connecting host=" + host);
  try {
    ws.addEventListener("open", () => { opened = true; log("[sdkws] native open host=" + host); onOpen(); });
    ws.addEventListener("message", () => {
      if (!gotFrame) { gotFrame = true; log("[sdkws] native first frame host=" + host); }
    });
    ws.addEventListener("close", (e: Any) => {
      const code = Number(e?.code ?? 0);
      if (opened) { log("[sdkws] native closed host=" + host + " code=" + code); return; }
      log("[sdkws] native failed host=" + host + " code=" + code);
      onFail();
    });
  } catch { /* a socket without listeners only loses the log */ }
}

/** Builds the replacement class. `useRust` starts true to skip the webview socket.
 *  A webview socket that fails before open moves the next socket to Rust. A Rust socket that fails
 *  before open moves the next one back, so the two alternate while the network is down. Once a
 *  webview socket opened, the webview path stays, because the Origin then is no problem. */
export function createShimWebSocket(Real: Any, transport: WsTransport, log: Log, useRust = false): Any {
  const state = { useRust, nativeWorks: false };
  const use = (rust: boolean, why: string) => {
    if (state.nativeWorks || state.useRust === rust) return;
    state.useRust = rust;
    log("[sdkws] next sockets open " + (rust ? "in Rust" : "in the webview") + " because " + why);
  };
  class ShimWebSocket {
    static readonly CONNECTING = CONNECTING;
    static readonly OPEN = OPEN;
    static readonly CLOSING = CLOSING;
    static readonly CLOSED = CLOSED;
    static [MARK] = true;
    /** True when sockets to Webex open in Rust. */
    static get viaRust(): boolean { return state.useRust; }
    static [Symbol.hasInstance](x: unknown): boolean { return x instanceof RustSocket || (!!Real && x instanceof Real); }

    constructor(url: string | URL, protocols?: string | string[]) {
      const href = String(url);
      // A constructor that returns an object gives that object to the caller of new.
      if (!isProxiedWsUrl(href)) return (protocols === undefined ? new Real(href) : new Real(href, protocols)) as Any;
      if (state.useRust) {
        const rs = new RustSocket(href, protocols, transport, log);
        rs.onFailBeforeOpen = () => use(false, "the Rust socket failed");
        return rs as Any;
      }
      const ws = protocols === undefined ? new Real(href) : new Real(href, protocols);
      watchNative(ws, href, log, () => { state.nativeWorks = true; }, () => use(true, "the webview socket failed"));
      return ws;
    }
  }
  if (Real?.prototype) Object.setPrototypeOf(ShimWebSocket.prototype, Real.prototype);
  return ShimWebSocket;
}

/** Replaces WebSocket on the target. Returns a function that puts the old class back. Safe to call twice. */
export function installWsShim(transport: WsTransport, log: Log, target: Any = globalThis): () => void {
  const current = target.WebSocket;
  if (!current || current[MARK]) return () => {};
  target.WebSocket = createShimWebSocket(current, transport, log);
  return () => { target.WebSocket = current; };
}

/** The transport over Tauri commands and the event sdk-ws. One listener serves all sockets. */
export function tauriTransport(invoke: Invoke, listen: (event: string, fn: (e: { payload: WsEvent }) => void) => Promise<unknown>): WsTransport {
  const handlers = new Map<string, (e: WsEvent) => void>();
  let started: Promise<void> | null = null;
  return {
    invoke,
    subscribe(id, fn) {
      handlers.set(id, fn);
      return () => { handlers.delete(id); };
    },
    ready() {
      started ??= listen("sdk-ws", (e) => { const p = e?.payload; if (p?.id) handlers.get(p.id)?.(p); }).then(() => {}, (err) => {
        started = null;
        throw err;
      });
      return started;
    },
  };
}

/** Reads a log line of the shim for the status panel. An open socket is a success.
 *  A failed socket and a close with an unusual code are failures. The host stays out of the result. */
export function socketStatusOf(msg: string): { ok: true } | { ok: false; stage: string } | null {
  if (!msg.startsWith("[sdkws] ")) return null;
  if (/ (rust|native) open host=/.test(msg)) return { ok: true };
  const m = / (rust|native) (failed|closed) host=\S* code=(\d+)/.exec(msg);
  if (!m) return null;
  const code = Number(m[3]);
  if (m[2] === "closed" && (code === 1000 || code === 1001 || code === 1005)) return null;
  return { ok: false, stage: (m[2] === "failed" ? "The socket failed with code " : "The socket closed with code ") + code };
}

/** Installs the shim in the Tauri app. Does nothing in a plain browser. */
export async function installWsShimForTauri(): Promise<void> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  const [{ invoke }, { getCurrentWebviewWindow }] = await Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/webviewWindow")]);
  // The listener of this window gets only the events that Rust sends to this window.
  const win = getCurrentWebviewWindow();
  const listen = (event: string, fn: (e: { payload: WsEvent }) => void) => win.listen<WsEvent>(event, fn);
  const log: Log = (msg) => {
    const s = socketStatusOf(msg);
    if (s?.ok) reportOk("live");
    else if (s) reportFail("live", s.stage);
    void invoke("ui_log", { msg }).catch(() => {});
  };
  installWsShim(tauriTransport(invoke as Invoke, listen), log, window);
  window.addEventListener("pagehide", closeAllRustSockets);
}
