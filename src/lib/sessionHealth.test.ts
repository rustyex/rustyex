import { describe, expect, it } from "vitest";
import { nextHealth, sessionBanner } from "./sessionHealth";

describe("sessionBanner", () => {
  it("shows nothing while the session is fine", () => {
    expect(sessionBanner("ok")).toBeNull();
  });
  it("offers Log in again when the refresh fails or the session ended", () => {
    expect(sessionBanner("failing")?.button).toBe("Log in again");
    expect(sessionBanner("ended")).toMatchObject({ button: "Log in again", tone: "error" });
  });
});

describe("nextHealth", () => {
  it("follows the events", () => {
    expect(nextHealth("ok", "refreshFailed")).toBe("failing");
    expect(nextHealth("failing", "tokenRefreshed")).toBe("ok");
    expect(nextHealth("failing", "sessionEnded")).toBe("ended");
  });
  it("keeps an ended session ended until the next login", () => {
    expect(nextHealth("ended", "tokenRefreshed")).toBe("ended");
    expect(nextHealth("ended", "refreshFailed")).toBe("ended");
    expect(nextHealth("ended", "loggedIn")).toBe("ok");
  });
});
