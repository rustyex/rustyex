import { describe, expect, it } from "vitest";
// @ts-ignore The build script is plain JavaScript without types.
import { distHash, ortCacheDir, pickDlls } from "../../scripts/ort-dist.mjs";

const TABLE = [
  "# feature set, target, url, hash",
  "cu12\tx86_64-pc-windows-msvc\thttps://example.test/cu12.tar.lzma2\taaa",
  "none\tx86_64-pc-windows-msvc\thttps://example.test/win.tar.lzma2\tbbb",
  "none\taarch64-pc-windows-msvc\thttps://example.test/arm.tar.lzma2\tccc",
  "",
].join("\n");

describe("distHash", () => {
  it("picks the row without extra features", () => {
    expect(distHash(TABLE, "x86_64-pc-windows-msvc")).toBe("bbb");
    expect(distHash(TABLE, "aarch64-pc-windows-msvc")).toBe("ccc");
  });
  it("returns null for an unknown target", () => {
    expect(distHash(TABLE, "x86_64-unknown-linux-gnu")).toBeNull();
  });
});

describe("ortCacheDir", () => {
  it("prefers ORT_CACHE_DIR", () => {
    expect(ortCacheDir("win32", { ORT_CACHE_DIR: "/c" }, "/h")).toBe("/c");
  });
  it("uses LOCALAPPDATA on Windows", () => {
    expect(ortCacheDir("win32", { LOCALAPPDATA: "/l" }, "/h")).toMatch(/l.ort\.pyke\.io$/);
    expect(ortCacheDir("win32", {}, "/h")).toBeNull();
  });
  it("uses the caches folder on macOS", () => {
    expect(ortCacheDir("darwin", {}, "/h")).toMatch(/Library.Caches.ort\.pyke\.io$/);
  });
  it("uses XDG_CACHE_HOME as it is on Linux", () => {
    expect(ortCacheDir("linux", { XDG_CACHE_HOME: "/x" }, "/h")).toBe("/x");
    expect(ortCacheDir("linux", { XDG_CACHE_HOME: "rel" }, "/h")).toMatch(/\.cache.ort\.pyke\.io$/);
  });
});

describe("pickDlls", () => {
  it("keeps the DLLs only", () => {
    expect(pickDlls(["onnxruntime.lib", "DirectML.dll", "x.DLL"])).toEqual(["DirectML.dll", "x.DLL"]);
  });
});
