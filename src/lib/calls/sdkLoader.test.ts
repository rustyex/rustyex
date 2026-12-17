import { beforeEach, describe, expect, it } from "vitest";
import type { SdkFileStatus } from "../api/sdk";
import { SdkLoadError, SdkMissingError, loadFactory, loadWebexFromFile, loadedSdkSha, refusal, resetLoadedSdk } from "./sdkLoader";
import type { LoaderDeps } from "./sdkLoader";

const PATH = "/data/sdk/webex-sdk.js";

function status(over: Partial<SdkFileStatus> = {}): SdkFileStatus {
  return { dir: "/data/sdk", path: PATH, exists: true, size: 5_000_000, sha256: "ab".repeat(32), version: "3.13.1", valid: true, problem: null, tested: true, ...over };
}

/** A small UMD script. It sets the global Webex like the browser bundle of the webex package. */
const FAKE_UMD = `/*! Webex JS SDK v3.13.1 */
!function(e,t){"object"==typeof exports&&"object"==typeof module?module.exports=t():"function"==typeof define&&define.amd?define([],t):"object"==typeof exports?exports.Webex=t():e.Webex=t()}(self,()=>({ version: "3.13.1", init: (o) => ({ fake: true, opts: o, meetings: {} }) }));`;

/** Deps that run a script in a plain object, as a script tag runs it in the page. */
function deps(over: Partial<LoaderDeps> = {}, scripts: Record<string, string> = { ["asset:" + PATH]: FAKE_UMD }) {
  const g: Record<string, unknown> = {};
  const injected: string[] = [];
  const d: LoaderDeps = {
    status: async () => status(),
    scriptUrl: (p) => "asset:" + p,
    inject: async (url) => {
      injected.push(url);
      const code = scripts[url];
      if (code === undefined) throw new Error("not found");
      // The UMD wrapper reads "self" and sets the global on it.
      new Function("self", "define", "exports", "module", code)(g, undefined, undefined, undefined);
    },
    globals: () => g,
    ...over,
  };
  return { d, g, injected };
}

beforeEach(() => resetLoadedSdk());

describe("refusal", () => {
  it("accepts a valid file", () => expect(refusal(status())).toBeNull());
  it("names a missing file", () => expect(refusal(status({ exists: false, valid: false }))).toMatch(/not installed/));
  it("gives the problem of an invalid file", () => expect(refusal(status({ valid: false, problem: "Too small." }))).toBe("Too small."));
});

describe("loadFactory", () => {
  it("runs the script and returns the global", async () => {
    const { d, injected } = deps();
    const f = await loadFactory(d);
    expect(injected).toEqual(["asset:" + PATH]);
    expect(f.version).toBe("3.13.1");
    expect(f.init({ a: 1 })).toMatchObject({ fake: true });
  });

  it("does not run a missing file", async () => {
    const { d, injected } = deps({ status: async () => status({ exists: false, valid: false, size: null, sha256: null }) });
    await expect(loadFactory(d)).rejects.toBeInstanceOf(SdkMissingError);
    expect(injected).toEqual([]);
  });

  it("does not run an invalid file", async () => {
    const { d, injected } = deps({ status: async () => status({ valid: false, problem: "Wrong banner." }) });
    await expect(loadFactory(d)).rejects.toThrow("Wrong banner.");
    expect(injected).toEqual([]);
  });

  it("reports a script that the browser blocks", async () => {
    const { d } = deps({}, {});
    const err = await loadFactory(d).catch((e) => e);
    expect(err).toBeInstanceOf(SdkLoadError);
    expect(err.message).toMatch(/did not load/);
  });

  it("reports a script that sets no Webex global", async () => {
    const { d } = deps({}, { ["asset:" + PATH]: "self.Other = {};" });
    await expect(loadFactory(d)).rejects.toThrow(/did not set Webex/);
  });

  it("reports a global without init", async () => {
    const { d } = deps({}, { ["asset:" + PATH]: "self.Webex = { version: '1' };" });
    await expect(loadFactory(d)).rejects.toBeInstanceOf(SdkLoadError);
  });
});

describe("loadWebexFromFile", () => {
  it("loads once and remembers the file hash", async () => {
    const { d, injected } = deps();
    expect(loadedSdkSha()).toBeNull();
    const a = await loadWebexFromFile(d);
    const b = await loadWebexFromFile(d);
    expect(a).toBe(b);
    expect(injected.length).toBe(1);
    expect(loadedSdkSha()).toBe("ab".repeat(32));
  });

  it("tries again after a failure", async () => {
    const bad = deps({ status: async () => status({ exists: false, valid: false }) });
    await expect(loadWebexFromFile(bad.d)).rejects.toBeInstanceOf(SdkMissingError);
    const good = deps();
    await expect(loadWebexFromFile(good.d)).resolves.toBeTruthy();
  });
});
