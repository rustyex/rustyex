// Session health. Rust refreshes the OAuth token in the background. This file decides what the banner says.
// Pure logic. The text never contains a token.

export type SessionHealth = "ok" | "failing" | "ended";

export interface SessionBannerInfo { text: string; button: string; tone: "warn" | "error" }

/** The banner for a health state. Null while the session is fine. */
export function sessionBanner(health: SessionHealth): SessionBannerInfo | null {
  if (health === "ended") return { text: "Your Webex session ended. Log in again to send and receive messages.", button: "Log in again", tone: "error" };
  if (health === "failing") return { text: "rustyex could not renew your Webex session. It keeps trying. Log in again if this stays.", button: "Log in again", tone: "warn" };
  return null;
}

/** The health after an event. A new token clears a failing state. An ended session stays ended until the next login. */
export function nextHealth(current: SessionHealth, event: "tokenRefreshed" | "refreshFailed" | "sessionEnded" | "loggedIn"): SessionHealth {
  if (event === "loggedIn") return "ok";
  if (event === "sessionEnded") return "ended";
  if (current === "ended") return "ended";
  return event === "refreshFailed" ? "failing" : "ok";
}
