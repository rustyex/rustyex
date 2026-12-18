// Live presence through the Webex SDK (S21). The presence plugin talks to the apheleia service.
// These functions take the SDK instance as a parameter. They never log tokens.
// A failure returns false or null and never throws. The service paths are unconfirmed against a real account.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Any = any;

/** What the user can pick for their own availability. */
export type Availability = "active" | "away" | "dnd";

export interface PresenceUpdate {
  id: string;
  /** Presence in the form of the People API, for example active, inactive or DoNotDisturb. Null when unknown. */
  status: string | null;
}

const UPDATE_EVENT = "event:apheleia.subscription_update";
const SUBSCRIPTION_TTL_S = 600;
const RENEW_MS = 8 * 60_000;
/** The longest duration that rustyex sends for "until I turn it off". */
export const LONG_TTL_S = 7 * 24 * 3600;

/** The event type that setStatus takes for an availability. */
export function toWebexStatus(a: Availability): string {
  return a === "away" ? "inactive" : a;
}

/** Converts a presence value of the apheleia service to the form of the People API. */
export function fromWebexStatus(s: unknown): string | null {
  switch (typeof s === "string" ? s.toLowerCase() : "") {
    case "active": return "active";
    case "inactive": return "inactive";
    case "dnd": return "DoNotDisturb";
    case "ooo": return "OutOfOffice";
    case "call": return "call";
    case "meeting": return "meeting";
    case "presenting": return "presenting";
    default: return null;
  }
}

/** The availability that matches a People API presence value. */
export function availabilityOf(status: string | null | undefined): Availability {
  return status === "DoNotDisturb" ? "dnd" : status === "inactive" ? "away" : "active";
}

/** Reads one status object from a subscribe response or a mercury event. Returns null when it has no subject. */
export function parseUpdate(data: Any): PresenceUpdate | null {
  const id = data?.subject;
  if (typeof id !== "string" || !id) return null;
  const raw = typeof data.status === "string" ? data.status : data.status?.status;
  // A missing status says nothing. rustyex then keeps the value that it has.
  if (raw === undefined) return null;
  return { id, status: fromWebexStatus(raw) };
}

/**
 * Sets my availability. A ttl in seconds ends it. Returns true when Webex accepted it.
 * The SDK takes the user id from its device, and rustyex does not register a device. The SDK then sends no subject
 * and Webex answers HTTP 400. So rustyex sends the same request with the uuid from my People API id.
 */
export async function setMyStatus(sdk: Any, a: Availability, ttlSeconds?: number, personId?: string): Promise<boolean> {
  try {
    const dev = sdk.internal.device;
    const uid = (typeof dev?.userId === "string" && dev.userId) || (personId ? uuidOf(personId) : null);
    const status = toWebexStatus(a);
    if (uid && typeof sdk.request === "function") {
      const body: Any = { subject: uid, eventType: status, ttl: ttlSeconds };
      if (status !== "dnd") body.label = uid;
      await sdk.request({ method: "POST", api: "apheleia", resource: "events", body });
    } else {
      await sdk.internal.presence.setStatus(status, ttlSeconds);
    }
    lastSetError = null;
    return true;
  } catch (e) {
    const err = e as { name?: unknown; statusCode?: unknown };
    lastSetError = (typeof err?.name === "string" ? err.name.slice(0, 40) : "Error") + (err?.statusCode ? " HTTP " + String(err.statusCode).slice(0, 3) : "");
    return false;
  }
}

/** The user uuid inside a People API id, or the id itself when it is a uuid. Null when neither. */
export function uuidOf(personId: string): string | null {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuid.test(personId)) return personId;
  try {
    const last = atob(personId.replace(/-/g, "+").replace(/_/g, "/")).split("/").pop() ?? "";
    return uuid.test(last) ? last : null;
  } catch { return null; }
}

/** Error name and HTTP status of the last failed setMyStatus, or null. It holds no ids or text. */
export let lastSetError: string | null = null;

export interface LiveDeps {
  getSdk: () => Promise<Any>;
  onUpdate: (list: PresenceUpdate[]) => void;
  /** Time after which the bridge subscribes again. The default is 8 minutes. */
  renewMs?: number;
}

export interface LivePresence {
  /** Subscribes to people that the bridge has not subscribed to yet, and renews old subscriptions. */
  track: (ids: string[]) => Promise<void>;
  /** False after the SDK failed. The caller then keeps polling. */
  readonly working: boolean;
  stop: () => void;
}

export function createLivePresence(deps: LiveDeps): LivePresence {
  let stopped = false;
  let failed = false;
  let sdk: Any | null = null;
  let off: (() => void) | null = null;
  const subscribed = new Map<string, number>();

  async function start(): Promise<Any | null> {
    if (stopped || failed) return null;
    if (sdk) return sdk;
    try {
      const s = await deps.getSdk();
      const mercury = s.internal.mercury;
      if (!mercury.connected) await mercury.connect();
      const handler = (e: Any) => {
        const u = parseUpdate(e?.data);
        if (u && !stopped) deps.onUpdate([u]);
      };
      mercury.on(UPDATE_EVENT, handler);
      off = () => { try { mercury.off(UPDATE_EVENT, handler); } catch { /* ignore */ } };
      sdk = s;
    } catch {
      failed = true;
    }
    return sdk;
  }

  return {
    get working() { return !failed; },
    async track(ids) {
      const now = Date.now();
      const renew = deps.renewMs ?? RENEW_MS;
      const due = [...new Set(ids)].filter((id) => now - (subscribed.get(id) ?? -Infinity) >= renew);
      if (due.length === 0) return;
      const s = await start();
      if (!s || stopped) return;
      try {
        const res = await s.internal.presence.subscribe(due, SUBSCRIPTION_TTL_S);
        for (const id of due) subscribed.set(id, now);
        const list = (res?.responses ?? []).map((r: Any) => parseUpdate(r?.data ?? r)).filter(Boolean) as PresenceUpdate[];
        if (list.length && !stopped) deps.onUpdate(list);
      } catch {
        // The next call tries again. Polling keeps the dots current in the meantime.
      }
    },
    stop() {
      stopped = true;
      off?.();
      off = null;
      subscribed.clear();
    },
  };
}

export interface MockPresenceSdk {
  internal: {
    mercury: { connected: boolean; connect: () => Promise<void>; on: (e: string, f: (x: Any) => void) => void; off: (e: string, f: (x: Any) => void) => void };
    presence: {
      subscribe: (ids: string[], ttl?: number) => Promise<{ responses: Any[] }>;
      setStatus: (status: string, ttl?: number) => Promise<void>;
    };
  };
  /** Sends a subscription update to the listeners. */
  emit: (subject: string, status: string) => void;
  /** Calls of setStatus, oldest first. */
  statuses: { status: string; ttl?: number }[];
  /** Ids that subscribe received, oldest first. */
  subscribed: string[];
}

/** A fake SDK for demo mode and tests. `initial` maps a person id to a status of the service. */
export function createMockPresenceSdk(initial: Record<string, string> = {}): MockPresenceSdk {
  const listeners = new Set<(x: Any) => void>();
  const statuses: { status: string; ttl?: number }[] = [];
  const subscribed: string[] = [];
  const emit = (subject: string, status: string) => { for (const f of [...listeners]) f({ data: { subject, status } }); };
  return {
    statuses,
    subscribed,
    emit,
    internal: {
      mercury: {
        connected: true,
        connect: async () => {},
        on: (e, f) => { if (e === UPDATE_EVENT) listeners.add(f); },
        off: (e, f) => { if (e === UPDATE_EVENT) listeners.delete(f); },
      },
      presence: {
        subscribe: async (ids) => {
          subscribed.push(...ids);
          return { responses: ids.filter((id) => id in initial).map((id) => ({ subject: id, status: initial[id] })) };
        },
        setStatus: async (status, ttl) => { statuses.push({ status, ttl }); },
      },
    },
  };
}
