// Storage of the SDK device in localStorage. This file has no import, so tests load it alone.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const STORAGE_KEY = "webex";
const PERSISTED_NAMESPACE = "Device";

/** Removes every namespace except the device from the SDK entry of an older start. */
export function scrubStoredNamespaces() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const all = JSON.parse(raw) as Record<string, unknown>;
    const kept: Record<string, unknown> = {};
    if (all && typeof all === "object" && PERSISTED_NAMESPACE in all) kept[PERSISTED_NAMESPACE] = all[PERSISTED_NAMESPACE];
    if (Object.keys(kept).length === Object.keys(all ?? {}).length) return;
    if (Object.keys(kept).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
}

/**
 * Bounded storage adapter for the SDK. It writes only the device namespace to localStorage,
 * so the SDK reuses its device across starts. Every other namespace, including the credentials
 * with the access token, stays in memory and ends with the page (ACT-04).
 * real is the SDK localStorage adapter. The adapter makes the error class that the SDK expects.
 */
export function createDeviceOnlyAdapter(real: Any): Any {
  // The SDK treats only its own NotFoundError as a missing key. The real adapter makes one.
  let notFound: Promise<new (m: string) => Error> | null = null;
  const notFoundClass = () => {
    notFound ??= real.bind("RustyexProbe", { logger: { info() {}, debug() {} } })
      .then((b: Any) => b.get("none"))
      .then(() => Error, (e: Any) => e.constructor);
    return notFound as Promise<new (m: string) => Error>;
  };
  return {
    bind(namespace: string, options: Any) {
      if (namespace === PERSISTED_NAMESPACE) return real.bind(namespace, options);
      const map = new Map<string, unknown>();
      return Promise.resolve({
        clear: () => Promise.resolve(map.clear()),
        del: (key: string) => Promise.resolve(void map.delete(key)),
        put: (key: string, value: unknown) => Promise.resolve(void map.set(key, value)),
        get: async (key: string) => {
          if (map.has(key)) return map.get(key);
          const Err = await notFoundClass();
          throw new Err("No value found for " + key);
        },
      });
    },
  };
}

/** The adapter of an SDK instance without credentials. It is the SDK default for browsers. */
export function probeDeviceAdapter(factory: Any): Any {
  const probe: Any = factory.init({ config: { logger: { level: "error" } } });
  return probe.config.storage.boundedAdapter;
}
