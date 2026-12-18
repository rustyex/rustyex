import { describe, expect, it, vi } from "vitest";
import { availabilityItems, durationItems, type AvailabilityActions } from "./availabilityItems";

function actions(): AvailabilityActions {
  return { set: vi.fn(), custom: vi.fn(), openStatus: vi.fn(), toggleQuiet: vi.fn() };
}
const base = { name: "Alex", current: "Available", ooo: false, quietLine: null, quietEnabled: false };

describe("availabilityItems", () => {
  it("keeps the top level short and puts the durations in submenus", () => {
    const extra = [{ label: "Settings", run: () => {} }, { label: "Log out", run: () => {} }];
    const items = availabilityItems(base, actions(), extra);
    expect(items.length).toBeLessThanOrEqual(10);
    const subs = items.filter((i) => i.submenu);
    expect(subs.map((i) => i.label)).toEqual(["Do not disturb", "Away"]);
    expect(subs.every((i) => i.submenu!.length === 6)).toBe(true);
    expect(items.at(-2)).toMatchObject({ label: "Settings", separatorBefore: true });
  });

  it("shows the optional status lines only when they apply", () => {
    const plain = availabilityItems(base, actions()).length;
    const full = availabilityItems({ ...base, statusText: "In Berlin", ooo: true, quietLine: "Quiet hours until 08:00" }, actions()).length;
    expect(full - plain).toBe(3);
  });

  it("runs the matching action for each row", () => {
    const act = actions();
    const items = availabilityItems(base, act);
    items.find((i) => i.label === "Available")!.run();
    expect(act.set).toHaveBeenCalledWith("active");
    items.find((i) => i.label === "Turn quiet hours on")!.run();
    expect(act.toggleQuiet).toHaveBeenCalled();
  });
});

describe("durationItems", () => {
  it("maps each row to a duration of the mode", () => {
    const act = actions();
    const rows = durationItems("dnd", act);
    rows[0].run();
    expect(act.set).toHaveBeenLastCalledWith("dnd", { minutes: 30 });
    rows.find((r) => r.label === "Until the end of today")!.run();
    expect(act.set).toHaveBeenLastCalledWith("dnd", "today");
    rows.find((r) => r.label === "Until I turn it off")!.run();
    expect(act.set).toHaveBeenLastCalledWith("dnd", "forever");
    rows.find((r) => r.label === "For a custom time")!.run();
    expect(act.custom).toHaveBeenCalledWith("dnd");
  });
});
