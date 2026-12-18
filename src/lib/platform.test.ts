import { describe, expect, it } from "vitest";
import { appDataPath, detectOs, deviceName, keys, modDown, modName, privacySettings, revealLabel } from "./platform";

describe("detectOs", () => {
  it("reads the user agent", () => {
    expect(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15")).toBe("macos");
    expect(detectOs("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)")).toBe("linux");
    expect(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/120.0")).toBe("windows");
    expect(detectOs("Mozilla/5.0 (Linux; Android 14)")).toBe("macos");
    expect(detectOs("Node.js/22")).toBe("macos");
  });
  it("lets the query flag win", () => {
    expect(detectOs("Macintosh", "?platform=linux")).toBe("linux");
    expect(detectOs("Macintosh", "?demo=1&platform=windows")).toBe("windows");
    expect(detectOs("Linux", "?platform=other")).toBe("linux");
  });
});

describe("keys", () => {
  it("names the main modifier", () => {
    expect(modName("macos")).toBe("Cmd");
    expect(modName("linux")).toBe("Ctrl");
    expect(keys("Mod+Shift+F", "macos")).toBe("Cmd+Shift+F");
    expect(keys("Mod+[ and Mod+]", "windows")).toBe("Ctrl+[ and Ctrl+]");
    expect(keys("Model", "linux")).toBe("Model");
  });
  it("takes Ctrl only off macOS", () => {
    const meta = { metaKey: true, ctrlKey: false };
    const ctrl = { metaKey: false, ctrlKey: true };
    expect(modDown(meta, "macos")).toBe(true);
    expect(modDown(ctrl, "macos")).toBe(true);
    expect(modDown(meta, "linux")).toBe(false);
    expect(modDown(ctrl, "linux")).toBe(true);
    expect(modDown({ metaKey: true, ctrlKey: true }, "windows")).toBe(false);
  });
});

describe("deviceName", () => {
  it("says Mac on macOS only", () => {
    expect(deviceName("macos")).toBe("Mac");
    expect(deviceName("linux")).toBe("computer");
    expect(deviceName("windows")).toBe("computer");
  });
});

describe("system names", () => {
  it("name the file manager and the privacy settings", () => {
    expect(revealLabel("macos")).toBe("Reveal in Finder");
    expect(revealLabel("windows")).toBe("Show in Explorer");
    expect(revealLabel("linux")).toBe("Show in folder");
    expect(privacySettings("macos")).toBe("System Settings under Privacy & Security");
    expect(privacySettings("linux")).not.toContain("System Settings");
  });
});

describe("appDataPath", () => {
  it("follows the data folder of each system", () => {
    expect(appDataPath(["sdk", "webex-sdk.js"], "macos")).toBe("~/Library/Application Support/dev.rustyex.app/sdk/webex-sdk.js");
    expect(appDataPath(["models"], "linux")).toBe("~/.local/share/dev.rustyex.app/models");
    expect(appDataPath(["models", "x"], "windows")).toBe("%APPDATA%\\dev.rustyex.app\\models\\x");
    expect(appDataPath([], "windows")).toBe("%APPDATA%\\dev.rustyex.app");
  });
});
