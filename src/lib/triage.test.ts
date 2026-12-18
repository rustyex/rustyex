import { describe, expect, it } from "vitest";
import { indexAfterRemove, stepIndex, triageAction } from "./triage";

const key = (k: string, extra: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...extra });

describe("triageAction", () => {
  it("maps the keys", () => {
    expect(triageAction(key("j"), false)).toBe("next");
    expect(triageAction(key("k"), false)).toBe("prev");
    expect(triageAction(key("e"), false)).toBe("done");
    expect(triageAction(key("h"), false)).toBe("remind");
    expect(triageAction(key("r"), false)).toBe("reply");
    expect(triageAction(key("Enter"), false)).toBe("open");
    expect(triageAction(key("x"), false)).toBeNull();
  });
  it("ignores keys while typing or with a modifier", () => {
    expect(triageAction(key("j"), true)).toBeNull();
    expect(triageAction(key("r", { metaKey: true }), false)).toBeNull();
    expect(triageAction(key("e", { shiftKey: true }), false)).toBeNull();
  });
});

describe("selection", () => {
  it("steps and stops at the ends", () => {
    expect(stepIndex(-1, 3, 1)).toBe(0);
    expect(stepIndex(-1, 3, -1)).toBe(2);
    expect(stepIndex(2, 3, 1)).toBe(2);
    expect(stepIndex(0, 3, -1)).toBe(0);
    expect(stepIndex(0, 0, 1)).toBe(-1);
  });
  it("keeps a place after a removal", () => {
    expect(indexAfterRemove(1, 2)).toBe(1);
    expect(indexAfterRemove(2, 2)).toBe(1);
    expect(indexAfterRemove(0, 0)).toBe(-1);
  });
});
