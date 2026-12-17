// Loads the Webex JS SDK file from the app data folder at run time. The file has no copy in this repo.
// The default build uses this loader. The file is the browser bundle of the webex package.
// The bundle sets the global Webex. The app reads it through the Tauri asset protocol.
import { convertFileSrc } from "@tauri-apps/api/core";
import { sdkApi } from "../api/sdk";
import type { SdkFileStatus } from "../api/sdk";

/** Name of the global that the browser bundle sets. */
export const SDK_GLOBAL = "Webex";

/** The SDK file is not there or did not pass the check. */
export class SdkMissingError extends Error {
  constructor(reason = "The Webex SDK is not installed. See docs/SDK.md.") {
    super(reason);
    this.name = "SdkMissingError";
  }
}

/** The SDK file is there but did not load. */
export class SdkLoadError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SdkLoadError";
  }
}

/** The parts of the loader that touch the outside. Tests replace them. */
export interface LoaderDeps {
  status(): Promise<SdkFileStatus>;
  /** Makes the URL that the script tag reads. */
  scriptUrl(path: string): string;
  /** Runs the script at the URL. Rejects when the script is blocked or fails. */
  inject(url: string): Promise<void>;
  /** The object that holds the global of the bundle. */
  globals(): Record<string, unknown>;
}

/** The object that the bundle sets as the global. */
export interface WebexFactory {
  init(options: unknown): unknown;
  version?: string;
}

const isFactory = (v: unknown): v is WebexFactory => !!v && typeof (v as WebexFactory).init === "function";

/** Gives the reason for a refusal, or null when the file may load. */
export function refusal(status: SdkFileStatus): string | null {
  if (!status.exists) return "The Webex SDK is not installed. See docs/SDK.md.";
  if (!status.valid) return status.problem ?? "The SDK file did not pass the check.";
  return null;
}

/** Checks the file, runs the script and returns the factory that it sets. */
export async function loadFactory(deps: LoaderDeps): Promise<WebexFactory> {
  const status = await deps.status();
  const reason = refusal(status);
  if (reason) throw new SdkMissingError(reason);
  try {
    await deps.inject(deps.scriptUrl(status.path));
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    throw new SdkLoadError("The SDK file did not load. " + detail);
  }
  const found = deps.globals()[SDK_GLOBAL];
  if (!isFactory(found)) throw new SdkLoadError("The SDK file ran, but it did not set " + SDK_GLOBAL + ".");
  return found;
}

/** Runs a script through a script element. */
function injectScript(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = url;
    el.async = true;
    el.onload = () => { el.remove(); resolve(); };
    el.onerror = () => { el.remove(); reject(new Error("The browser blocked the script or could not read it.")); };
    document.head.appendChild(el);
  });
}

const realDeps: LoaderDeps = {
  status: () => sdkApi.sdkFileStatus(),
  scriptUrl: (path) => convertFileSrc(path),
  inject: injectScript,
  globals: () => globalThis as unknown as Record<string, unknown>,
};

let loaded: { factory: WebexFactory; sha256: string | null } | null = null;

/** The SHA-256 of the file that this run has loaded, or null before the first load. */
export const loadedSdkSha = (): string | null => loaded?.sha256 ?? null;

/** Loads the SDK file once per run. A later call returns the loaded factory. */
export async function loadWebexFromFile(deps: LoaderDeps = realDeps): Promise<WebexFactory> {
  if (loaded) return loaded.factory;
  const status = await deps.status();
  const factory = await loadFactory({ ...deps, status: async () => status });
  loaded = { factory, sha256: status.sha256 };
  return factory;
}

/** For tests. Forgets the loaded factory. */
export function resetLoadedSdk(): void {
  loaded = null;
}
