// Loads the real browser bundle from node_modules when it is there. The bundle is Cisco code and has no copy in the repo.
// The test makes no network call. It skips when the webex package is not installed.
// The project types have no Node module declarations. The test runs in Node.
// @ts-ignore
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { createDeviceOnlyAdapter, probeDeviceAdapter } from "./sdkStorage";
import { loadFactory } from "./sdkLoader";

const BUNDLE = "node_modules/webex/umd/webex.min.js";

describe.skipIf(!existsSync(BUNDLE))("real webex bundle", () => {
  it("loads through the loader and gives the device adapter", async () => {
    const store = new Map<string, string>();
    const box: Record<string, unknown> = {
      console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, TextEncoder, TextDecoder, URL, URLSearchParams,
      crypto: globalThis.crypto, Worker: class { postMessage() {} terminate() {} addEventListener() {} }, Blob, Event, EventTarget, AbortController, Promise, atob, btoa, Uint8Array, performance,
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) },
      navigator: { userAgent: "Mozilla/5.0 Chrome/120", mediaDevices: {}, onLine: true },
      location: { href: "http://localhost/", protocol: "http:", host: "localhost" },
      document: { createElement: () => ({}), addEventListener() {}, querySelector: () => null },
      addEventListener() {}, removeEventListener() {},
      process: { env: {}, version: "v20", nextTick: (f: (...a: unknown[]) => void, ...a: unknown[]) => queueMicrotask(() => f(...a)) },
      fetch: async () => { throw new Error("no network in tests"); },
    };
    box.self = box; box.window = box; box.globalThis = box;
    vm.createContext(box);
    const code = readFileSync(BUNDLE, "utf8");
    const factory = await loadFactory({
      status: async () => ({ dir: "", path: BUNDLE, exists: true, size: code.length, sha256: "", version: "x", valid: true, problem: null, tested: true }),
      scriptUrl: (p) => p,
      inject: async () => { vm.runInContext(code, box); },
      globals: () => box,
    });
    expect(typeof factory.init).toBe("function");
    const real = probeDeviceAdapter(factory);
    const adapter = createDeviceOnlyAdapter(real);
    // A key that is not stored must reject with the error class of the SDK, so the SDK treats it as missing.
    const bound = await adapter.bind("Credentials", { logger: { info() {}, debug() {} } });
    await bound.put("a", 1);
    expect(await bound.get("a")).toBe(1);
    const miss = await bound.get("none").catch((e: Error) => e);
    const device = await real.bind("RustyexProbe", { logger: { info() {}, debug() {} } });
    const sdkMiss = await device.get("none").catch((e: Error) => e);
    expect(miss).toBeInstanceOf(sdkMiss.constructor);
    // Only the device namespace reaches localStorage.
    expect(store.has("webex")).toBe(false);
  });
});
