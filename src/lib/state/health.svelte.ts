// Session health. The banner reads it. Rust sends the events when the background refresh fails.
import { nextHealth, type SessionHealth } from "../sessionHealth";

export const health = $state<{ v: SessionHealth }>({ v: "ok" });

export function applyHealth(event: Parameters<typeof nextHealth>[1]) {
  health.v = nextHealth(health.v, event);
}
