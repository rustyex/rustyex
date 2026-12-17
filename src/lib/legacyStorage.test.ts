import { describe, expect, it } from "vitest";
import { migrateLegacyKeys } from "./legacyStorage";

function fake(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe("migrateLegacyKeys", () => {
  it("copies old keys to the new prefix", () => {
    const s = fake({ "rustex.zoom": "1.2", "rustex.emoji.tone": "3", other: "x" });
    expect(migrateLegacyKeys(s)).toBe(2);
    expect(s.m.get("rustyex.zoom")).toBe("1.2");
    expect(s.m.get("rustyex.emoji.tone")).toBe("3");
    expect(s.m.get("other")).toBe("x");
  });
  it("keeps a new key that exists", () => {
    const s = fake({ "rustex.zoom": "1.2", "rustyex.zoom": "2" });
    expect(migrateLegacyKeys(s)).toBe(0);
    expect(s.m.get("rustyex.zoom")).toBe("2");
  });
});
