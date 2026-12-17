// When the rail shows the connection dot. The first seconds after start stay quiet,
// because the app is always "connecting" then.
export const CONN_GRACE_MS = 8000;

export type ConnState = "online" | "connecting" | "offline";

/** Offline shows after the grace time since start. Connecting shows only when it lasts longer than the grace time. */
export function showConnDot(conn: ConnState, since: number, startedAt: number, now: number, grace = CONN_GRACE_MS): boolean {
  if (conn === "online") return false;
  if (now - startedAt < grace) return false;
  return conn === "offline" || now - since >= grace;
}
