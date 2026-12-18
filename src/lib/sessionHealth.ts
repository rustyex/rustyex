// Session health. Rust refreshes the OAuth token in the background. This file decides what the banner says.
// Pure logic. The text never contains a token.

export type SessionHealth = "ok" | "failing" | "ended";

export interface SessionBannerInfo { text: string; button: string; tone: "warn" | "error" }

import { t } from "./i18n.svelte";

/** The banner for a health state. Null while the session is fine. */
export function sessionBanner(health: SessionHealth): SessionBannerInfo | null {
  if (health === "ended") return { text: t("session.banner.ended"), button: t("session.loginAgain"), tone: "error" };
  if (health === "failing") return { text: t("session.banner.failing"), button: t("session.loginAgain"), tone: "warn" };
  return null;
}

/** The health after an event. A new token clears a failing state. An ended session stays ended until the next login. */
export function nextHealth(current: SessionHealth, event: "tokenRefreshed" | "refreshFailed" | "sessionEnded" | "loggedIn"): SessionHealth {
  if (event === "loggedIn") return "ok";
  if (event === "sessionEnded") return "ended";
  if (current === "ended") return "ended";
  return event === "refreshFailed" ? "failing" : "ok";
}
