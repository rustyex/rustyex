// Sends the HTTP requests of the Webex JS SDK through Rust. The webview adds the Origin of the app
// to every request, and Webex answers 400 to it. The Origin is tauri://localhost on macOS and Linux
// and http://tauri.localhost or https://tauri.localhost in WebView2 on Windows. The shim runs on
// every system. The SDK (@webex/http-core) uses XMLHttpRequest in a browser. The shim replaces
// the global class. A request to a Webex host goes to
// the Tauri command sdk_http, which sends no Origin. Every other request goes to the real class.
// The shim never logs headers or bodies, because they hold the access token.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Any = any;
export type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

/** A host must end with one of these. Rust checks the same list. */
export const PROXY_SUFFIXES = [".wbx2.com", ".webex.com", ".ciscospark.com", ".webexcontent.com"];
const MARK = Symbol.for("rustyex.httpShim");

/** True for an https url on a Webex host. */
export function isProxiedUrl(url: string, base?: string): boolean {
  try {
    const u = new URL(url, base ?? (typeof location !== "undefined" ? location.href : undefined));
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    return PROXY_SUFFIXES.some((s) => h.endsWith(s) && h.length > s.length);
  } catch {
    return false;
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Turns an XHR body into bytes. A form body also gives its content type. */
export async function encodeBody(body: unknown): Promise<{ bytes: Uint8Array; contentType?: string } | null> {
  if (body == null) return null;
  if (typeof body === "string") return { bytes: new TextEncoder().encode(body) };
  if (body instanceof Uint8Array) return { bytes: body };
  if (body instanceof ArrayBuffer) return { bytes: new Uint8Array(body) };
  if (ArrayBuffer.isView(body)) return { bytes: new Uint8Array(body.buffer, body.byteOffset, body.byteLength) };
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    return { bytes: new Uint8Array(await body.arrayBuffer()), contentType: body.type || undefined };
  }
  // FormData and URLSearchParams. The Response class builds the multipart body and its boundary.
  const res = new Response(body as BodyInit);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? undefined };
}

interface Reply { status: number; statusText: string; headers: [string, string][]; body: string; url: string }

const EVENTS = ["readystatechange", "loadstart", "progress", "abort", "error", "load", "timeout", "loadend"] as const;

/** Builds the replacement class. It wraps the real class for requests that stay in the webview. */
export function createProxyXhr(Real: Any, invoke: Invoke, baseUrl?: string): Any {
  class ProxyXhr {
    static readonly UNSENT = 0;
    static readonly OPENED = 1;
    static readonly HEADERS_RECEIVED = 2;
    static readonly LOADING = 3;
    static readonly DONE = 4;
    readonly UNSENT = 0;
    readonly OPENED = 1;
    readonly HEADERS_RECEIVED = 2;
    readonly LOADING = 3;
    readonly DONE = 4;
    static [MARK] = true;

    onreadystatechange: Any = null;
    onloadstart: Any = null;
    onprogress: Any = null;
    onabort: Any = null;
    onerror: Any = null;
    onload: Any = null;
    ontimeout: Any = null;
    onloadend: Any = null;
    upload: Any = { onprogress: null, onload: null, onerror: null, onabort: null, ontimeout: null, onloadend: null, onloadstart: null, addEventListener() {}, removeEventListener() {} };

    private mode: "unset" | "real" | "proxy" = "unset";
    private real: Any = null;
    private listeners = new Map<string, Set<Any>>();
    private _readyState = 0;
    private _status = 0;
    private _statusText = "";
    private _responseURL = "";
    private _responseType = "";
    private _timeout = 0;
    private _withCredentials = false;
    private bytes: Uint8Array | null = null;
    private contentType = "";
    private replyHeaders: [string, string][] = [];
    private method = "GET";
    private url = "";
    private reqHeaders: [string, string][] = [];
    private done = false;
    private aborted = false;

    get readyState(): number { return this.mode === "real" ? this.real.readyState : this._readyState; }
    get status(): number { return this.mode === "real" ? this.real.status : this._status; }
    get statusText(): string { return this.mode === "real" ? this.real.statusText : this._statusText; }
    get responseURL(): string { return this.mode === "real" ? this.real.responseURL : this._responseURL; }
    get responseType(): string { return this._responseType; }
    set responseType(v: string) { this._responseType = v; if (this.mode === "real") this.real.responseType = v; }
    get timeout(): number { return this._timeout; }
    set timeout(v: number) { this._timeout = v; if (this.mode === "real") this.real.timeout = v; }
    get withCredentials(): boolean { return this._withCredentials; }
    set withCredentials(v: boolean) { this._withCredentials = v; if (this.mode === "real") this.real.withCredentials = v; }
    get responseXML(): null { return this.mode === "real" ? this.real.responseXML : null; }

    get responseText(): string {
      if (this.mode === "real") return this.real.responseText;
      if (!this.done || !this.bytes) return "";
      return this._responseType === "" || this._responseType === "text" ? new TextDecoder().decode(this.bytes) : "";
    }

    get response(): Any {
      if (this.mode === "real") return this.real.response;
      if (!this.done || !this.bytes) return this._responseType === "" || this._responseType === "text" ? "" : null;
      switch (this._responseType) {
        case "arraybuffer": return this.bytes.buffer.slice(this.bytes.byteOffset, this.bytes.byteOffset + this.bytes.byteLength);
        case "blob": return new Blob([this.bytes as BlobPart], { type: this.contentType });
        case "json": try { return JSON.parse(new TextDecoder().decode(this.bytes)); } catch { return null; }
        default: return new TextDecoder().decode(this.bytes);
      }
    }

    open(method: string, url: string | URL, async_ = true, user?: string | null, password?: string | null): void {
      const href = String(url);
      if (!isProxiedUrl(href, baseUrl)) {
        this.mode = "real";
        const r = new Real();
        this.real = r;
        for (const ev of EVENTS) {
          r["on" + ev] = (e: Any) => (this as Any)["on" + ev]?.call(this, e);
          for (const l of this.listeners.get(ev) ?? []) r.addEventListener(ev, l);
        }
        for (const ev of ["progress", "load", "error", "abort", "timeout", "loadend", "loadstart"]) {
          r.upload["on" + ev] = (e: Any) => this.upload["on" + ev]?.call(this.upload, e);
        }
        r.open(method, href, async_, user, password);
        // These settings may come before open. The real object takes them after open.
        if (this._withCredentials) r.withCredentials = true;
        if (this._timeout) r.timeout = this._timeout;
        if (this._responseType) r.responseType = this._responseType;
        return;
      }
      this.mode = "proxy";
      this.method = method;
      this.url = new URL(href, baseUrl ?? (typeof location !== "undefined" ? location.href : undefined)).href;
      this.reqHeaders = [];
      this.done = false;
      this.aborted = false;
      this.setState(1);
    }

    setRequestHeader(name: string, value: string): void {
      if (this.mode === "real") return this.real.setRequestHeader(name, value);
      if (this.mode !== "proxy") throw new Error("InvalidStateError");
      this.reqHeaders.push([name, String(value)]);
    }

    overrideMimeType(mime: string): void { if (this.mode === "real") this.real.overrideMimeType(mime); }

    send(body?: Any): void {
      if (this.mode === "real") return this.real.send(body);
      if (this.mode !== "proxy") throw new Error("InvalidStateError");
      void this.sendProxy(body);
    }

    private async sendProxy(body: Any): Promise<void> {
      this.emit("loadstart");
      let reply: Reply;
      try {
        const enc = await encodeBody(body);
        const headers = [...this.reqHeaders];
        if (enc?.contentType && !headers.some(([k]) => k.toLowerCase() === "content-type")) headers.push(["Content-Type", enc.contentType]);
        const out = await invoke("sdk_http", {
          req: { method: this.method, url: this.url, headers, body: enc && enc.bytes.length ? bytesToBase64(enc.bytes) : null, timeoutMs: this._timeout > 0 ? this._timeout : null },
        });
        reply = out as Reply;
        if (!reply || typeof reply.status !== "number") throw new Error("bad reply");
      } catch (e) {
        if (this.aborted) return;
        const timedOut = String((e as Any)?.message ?? e) === "timeout" || e === "timeout";
        this.done = true;
        this._readyState = 4;
        this.emit("readystatechange");
        this.emit(timedOut ? "timeout" : "error");
        this.emit("loadend");
        return;
      }
      if (this.aborted) return;
      this.bytes = base64ToBytes(reply.body ?? "");
      this._status = reply.status;
      this._statusText = reply.statusText ?? "";
      this._responseURL = reply.url ?? this.url;
      this.replyHeaders = reply.headers ?? [];
      this.contentType = this.replyHeaders.find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
      this.setState(2);
      this.setState(3);
      this.done = true;
      this.setState(4);
      this.emit("progress", this.bytes.length);
      this.emit("load", this.bytes.length);
      this.emit("loadend", this.bytes.length);
    }

    abort(): void {
      if (this.mode === "real") return this.real.abort();
      if (this.mode !== "proxy" || this.done || this.aborted) return;
      this.aborted = true;
      this._readyState = 0;
      this.emit("abort");
      this.emit("loadend");
    }

    getAllResponseHeaders(): string {
      if (this.mode === "real") return this.real.getAllResponseHeaders();
      return this.replyHeaders.map(([k, v]) => k.toLowerCase() + ": " + v + "\r\n").join("");
    }

    getResponseHeader(name: string): string | null {
      if (this.mode === "real") return this.real.getResponseHeader(name);
      const n = name.toLowerCase();
      const found = this.replyHeaders.filter(([k]) => k.toLowerCase() === n).map(([, v]) => v);
      return found.length ? found.join(", ") : null;
    }

    addEventListener(type: string, fn: Any): void {
      if (this.mode === "real") this.real.addEventListener(type, fn);
      let set = this.listeners.get(type);
      if (!set) this.listeners.set(type, (set = new Set()));
      set.add(fn);
    }
    removeEventListener(type: string, fn: Any): void {
      if (this.mode === "real") this.real.removeEventListener(type, fn);
      this.listeners.get(type)?.delete(fn);
    }
    dispatchEvent(): boolean { return true; }

    private setState(n: number): void {
      this._readyState = n;
      this.emit("readystatechange");
    }

    private emit(type: string, loaded = 0): void {
      const ev = { type, target: this, currentTarget: this, loaded, total: loaded, lengthComputable: loaded > 0 };
      try { (this as Any)["on" + type]?.call(this, ev); } catch { /* a handler error must not stop the request */ }
      for (const l of this.listeners.get(type) ?? []) {
        try { typeof l === "function" ? l.call(this, ev) : l?.handleEvent?.(ev); } catch { /* same */ }
      }
    }
  }
  return ProxyXhr;
}

/** Replaces XMLHttpRequest on the target. Returns a function that puts the old class back. Safe to call twice. */
export function installHttpShim(invoke: Invoke, target: Any = globalThis): () => void {
  const current = target.XMLHttpRequest;
  if (!current || current[MARK]) return () => {};
  target.XMLHttpRequest = createProxyXhr(current, invoke, target.location?.href);
  return () => { target.XMLHttpRequest = current; };
}

/** Installs the shim in the Tauri app. Does nothing in a plain browser. */
export async function installHttpShimForTauri(): Promise<void> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  const { invoke } = await import("@tauri-apps/api/core");
  installHttpShim(invoke as Invoke, window);
}
