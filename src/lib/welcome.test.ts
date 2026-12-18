import { describe, expect, it } from "vitest";
import { WELCOME_KEY, markWelcomeSeen, readWelcome, welcomeFlag, welcomeOnReady } from "./welcome";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe("welcome sheet", () => {
  it("opens after the first login and stays pending until closed", () => {
    const s = memory();
    expect(welcomeOnReady(s, true)).toBe(true);
    expect(readWelcome(s)).toBe("pending");
    // A restart before the user closed the sheet opens it again.
    expect(welcomeOnReady(s, false)).toBe(true);
  });

  it("shows once", () => {
    const s = memory();
    welcomeOnReady(s, true);
    markWelcomeSeen(s);
    expect(readWelcome(s)).toBe("seen");
    expect(welcomeOnReady(s, false)).toBe(false);
    expect(welcomeOnReady(s, true)).toBe(false);
    expect(welcomeOnReady(s, false, true)).toBe(false);
  });

  it("stays closed for a user who never passed the login screen", () => {
    const s = memory();
    expect(welcomeOnReady(s, false)).toBe(false);
    expect(readWelcome(s)).toBe(null);
  });

  it("the demo flag acts like a first login", () => {
    const s = memory();
    expect(welcomeOnReady(s, false, true)).toBe(true);
    expect(readWelcome(s)).toBe("pending");
  });

  it("ignores unknown values and a broken store", () => {
    const s = memory();
    s.setItem(WELCOME_KEY, "yes");
    expect(readWelcome(s)).toBe(null);
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(welcomeOnReady(broken, true)).toBe(true);
    expect(() => markWelcomeSeen(broken)).not.toThrow();
    expect(welcomeOnReady(null, false)).toBe(false);
  });

  it("reads the demo flag", () => {
    expect(welcomeFlag("?demo&welcome=1")).toBe(true);
    expect(welcomeFlag("?demo&welcome")).toBe(true);
    expect(welcomeFlag("?demo&welcome=0")).toBe(false);
    expect(welcomeFlag("?demo")).toBe(false);
  });
});
