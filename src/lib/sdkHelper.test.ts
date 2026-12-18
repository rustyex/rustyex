import { describe, expect, it } from "vitest";
import type { SdkFileStatus } from "./api/sdk";
import { needsAutoCheck, sdkHelperVerdict, sdkInstallCommand } from "./sdkHelper";

const base: SdkFileStatus = { dir: "/d", path: "/d/webex-sdk.js", exists: false, size: null, sha256: null, version: null, valid: false, problem: null, tested: false };

describe("needsAutoCheck", () => {
  it("checks once when no result is there", () => {
    expect(needsAutoCheck(false, null, false, null)).toBe(true);
    expect(needsAutoCheck(false, null, true, null)).toBe(false);
    expect(needsAutoCheck(false, base, false, null)).toBe(false);
    expect(needsAutoCheck(true, null, false, null)).toBe(false);
  });

  it("does not check again after a failed check", () => {
    expect(needsAutoCheck(false, null, false, "Permission denied")).toBe(false);
    expect(needsAutoCheck(false, null, false, "")).toBe(false);
  });
});

describe("sdkHelperVerdict", () => {
  it("reports a missing file", () => {
    const v = sdkHelperVerdict(base, false);
    expect(v.tone).toBe("warn");
    expect(v.text).toContain("webex-sdk.js");
  });

  it("reports a valid tested file", () => {
    const v = sdkHelperVerdict({ ...base, exists: true, valid: true, tested: true, version: "3.13.1" }, false);
    expect(v).toEqual({ tone: "ok", text: expect.stringContaining("Version 3.13.1.") });
  });

  it("warns about an untested version", () => {
    const v = sdkHelperVerdict({ ...base, exists: true, valid: true, tested: false, version: "4.0.0" }, false);
    expect(v.tone).toBe("warn");
    expect(v.text).toContain("another version");
  });

  it("passes on the problem of a bad file", () => {
    const v = sdkHelperVerdict({ ...base, exists: true, problem: "The file is too small for the Webex SDK." }, false);
    expect(v.tone).toBe("bad");
    expect(v.text).toContain("too small");
  });

  it("shows the check state and errors", () => {
    expect(sdkHelperVerdict(null, true).text).toBe("Checking the folder.");
    expect(sdkHelperVerdict(null, false).tone).toBe("idle");
    expect(sdkHelperVerdict(base, false, "denied").tone).toBe("bad");
  });
});

describe("sdkInstallCommand", () => {
  it("builds a shell command with a quoted folder", () => {
    const c = sdkInstallCommand("macos", "/Users/a b/it's/sdk");
    expect(c).toContain("mkdir -p '/Users/a b/it'\\''s/sdk'");
    expect(c).toContain("tar -xzO package/umd/webex.min.js > webex-sdk.js");
  });
  it("expands a leading tilde through HOME", () => {
    expect(sdkInstallCommand("linux", "~/.local/share/x")).toContain(`mkdir -p "$HOME"'/.local/share/x'`);
  });
  it("builds a PowerShell command on Windows", () => {
    const c = sdkInstallCommand("windows", "C:\\Users\\o'k\\sdk");
    expect(c).toContain("$d = 'C:\\Users\\o''k\\sdk'");
    expect(c).toContain("curl.exe");
    expect(c).toContain("Move-Item -Force package/umd/webex.min.js webex-sdk.js");
  });
});
