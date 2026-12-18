import { describe, expect, it } from "vitest";
import { materialWanted, transparencyReduced } from "./glass";

describe("transparencyReduced", () => {
  it("follows the setting", () => {
    expect(transparencyReduced(true, false)).toBe(true);
  });
  it("follows the system", () => {
    expect(transparencyReduced(false, true)).toBe(true);
    expect(transparencyReduced(undefined, true)).toBe(true);
  });
  it("is off when both are off", () => {
    expect(transparencyReduced(undefined, false)).toBe(false);
    expect(transparencyReduced(false, false)).toBe(false);
  });
});

describe("materialWanted", () => {
  it("needs the setting", () => {
    expect(materialWanted(undefined, false)).toBe(false);
    expect(materialWanted(true, false)).toBe(true);
  });
  it("turns off while transparency is reduced", () => {
    expect(materialWanted(true, true)).toBe(false);
  });
  it("needs macOS", () => {
    expect(materialWanted(true, false, "macos")).toBe(true);
    expect(materialWanted(true, false, "linux")).toBe(false);
    expect(materialWanted(true, false, "windows")).toBe(false);
  });
});
