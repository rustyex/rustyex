import { describe, expect, it } from "vitest";
import { planDropIn } from "./dropIn";

describe("planDropIn", () => {
  const info = { sipAddress: "room@example.webex.com", meetingLink: "https://example.webex.com/meet/room" };
  it("starts an audio only call without the pre-join sheet", () => {
    const plan = planDropIn(true, "Platform", "r1", info);
    expect(plan.kind).toBe("call");
    if (plan.kind !== "call") return;
    expect(plan.request.video).toBe(false);
    expect(plan.request.skipPreJoin).toBe(true);
    expect(plan.request.destination).toBe(info.sipAddress);
    expect(plan.request.fallbackUrl).toBe(info.meetingLink);
    expect(plan.request.roomId).toBe("r1");
  });
  it("falls back to the meeting link when there is no SIP address", () => {
    const plan = planDropIn(true, "Platform", "r1", { sipAddress: null, meetingLink: info.meetingLink });
    expect(plan.kind === "call" && plan.request.destination).toBe(info.meetingLink);
  });
  it("opens the Webex app without in-app calls", () => {
    expect(planDropIn(false, "Platform", "r1", info)).toEqual({ kind: "webex" });
  });
  it("reports a space without any address", () => {
    expect(planDropIn(true, "Platform", "r1", { sipAddress: null, meetingLink: null })).toEqual({ kind: "none" });
  });
});
