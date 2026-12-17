// Demo backend for Webex Calling. It makes no network calls.
import type { ActiveCall, CallHistoryEntry, CallingBackend, CallingHooks } from "./model";

const MIN = 60_000;

function seed(): CallHistoryEntry[] {
  const now = Date.now();
  const e = (id: string, number: string, name: string | undefined, direction: CallHistoryEntry["direction"], agoMin: number, seconds: number): CallHistoryEntry => ({
    id, number, name, direction, start: new Date(now - agoMin * MIN).toISOString(), seconds,
  });
  return [
    e("h1", "+49 711 555 0142", "Priya Nair", "outgoing", 35, 412),
    e("h2", "+49 30 555 0199", "Jonas Weber", "missed", 190, 0),
    e("h3", "+1 415 555 0134", undefined, "incoming", 1500, 88),
    e("h4", "+49 711 555 0177", "Mei Tanaka", "outgoing", 3000, 1260),
  ];
}

export class MockCallingBackend implements CallingBackend {
  private hooks: CallingHooks | null = null;
  private entries = seed();
  private call: ActiveCall | null = null;
  private timers: number[] = [];

  async start(hooks: CallingHooks) { this.hooks = hooks; }
  async history() { return [...this.entries]; }

  private set(c: ActiveCall | null) {
    this.call = c;
    this.hooks?.onCall(c ? { ...c } : null);
  }
  private later(fn: () => void, ms: number) { this.timers.push(window.setTimeout(fn, ms)); }

  async dial(number: string) {
    if (this.call) { this.hooks?.onError("A call is already active."); return; }
    this.set({ id: "c" + Date.now(), number, direction: "outgoing", status: "dialing", muted: false, connectedAt: 0 });
    this.later(() => this.call && this.set({ ...this.call, status: "ringing" }), 700);
    this.later(() => this.call && this.set({ ...this.call, status: "connected", connectedAt: Date.now() }), 2200);
  }
  async answer() {
    if (this.call) this.set({ ...this.call, status: "connected", connectedAt: Date.now() });
  }
  async hangup() {
    const c = this.call;
    if (!c) return;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const seconds = c.connectedAt ? Math.round((Date.now() - c.connectedAt) / 1000) : 0;
    this.entries = [{ id: "h" + Date.now(), number: c.number, name: c.name, direction: c.direction === "incoming" && !c.connectedAt ? "missed" : c.direction, start: new Date(c.connectedAt || Date.now()).toISOString(), seconds }, ...this.entries];
    this.set(null);
    this.hooks?.onHistory([...this.entries]);
  }
  async hold(on: boolean) {
    if (this.call?.status === "connected" || this.call?.status === "held") this.set({ ...this.call, status: on ? "held" : "connected" });
  }
  async mute(on: boolean) { if (this.call) this.set({ ...this.call, muted: on }); }
  async sendDtmf() { /* no sound in demo */ }
  dispose() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.hooks = null;
  }
}
