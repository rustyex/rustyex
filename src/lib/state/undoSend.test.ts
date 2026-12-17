import { describe, expect, it } from "vitest";
import { holdDueAt, shouldHold, undoDelay, undoToastText } from "./undoSend";

describe("undo send", () => {
  it("uses 5 seconds when the setting is missing", () => {
    expect(undoDelay(undefined)).toBe(5);
    expect(undoDelay(null)).toBe(5);
    expect(undoDelay(Number.NaN)).toBe(5);
  });
  it("keeps 0 and clamps the range", () => {
    expect(undoDelay(0)).toBe(0);
    expect(undoDelay(10)).toBe(10);
    expect(undoDelay(-3)).toBe(0);
    expect(undoDelay(500)).toBe(30);
  });
  it("holds only text messages and only with a delay", () => {
    expect(shouldHold(5, false)).toBe(true);
    expect(shouldHold(0, false)).toBe(false);
    expect(shouldHold(5, true)).toBe(false);
  });
  it("adds the delay to now", () => {
    expect(holdDueAt(1_000, 5).getTime()).toBe(6_000);
  });
  it("words the toast", () => {
    expect(undoToastText(1)).toBe("Sending in 1 second.");
    expect(undoToastText(5)).toBe("Sending in 5 seconds.");
  });
});
