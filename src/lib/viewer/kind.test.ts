import { describe, expect, it } from "vitest";
import { blobType, extOf, prettyText, previewKind, stepIndex } from "./kind";

describe("previewKind", () => {
  it("uses a specific MIME type", () => {
    expect(previewKind("x.bin", "application/pdf")).toBe("pdf");
    expect(previewKind("a", "image/png")).toBe("image");
    expect(previewKind("a", "video/quicktime")).toBe("video");
    expect(previewKind("a", "audio/mpeg")).toBe("audio");
    expect(previewKind("a", "text/plain; charset=utf-8")).toBe("text");
    expect(previewKind("a", "application/json")).toBe("text");
  });
  it("falls back to the extension for missing or generic types", () => {
    expect(previewKind("Report.PDF", null)).toBe("pdf");
    expect(previewKind("main.rs", "application/octet-stream")).toBe("text");
    expect(previewKind("clip.mov", undefined)).toBe("video");
    expect(previewKind("Dockerfile", null)).toBe("text");
    expect(previewKind("noext", null)).toBe("other");
  });
  it("shows Office files and RTF as other", () => {
    expect(previewKind("deck.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation")).toBe("other");
    expect(previewKind("a.rtf", "text/rtf")).toBe("other");
    expect(previewKind("a.psd", "image/vnd.adobe.photoshop")).toBe("other");
    expect(previewKind("a.mkv", "video/x-matroska")).toBe("other");
  });
  it("reads code files with x- types by extension", () => {
    expect(previewKind("a.py", "text/x-python")).toBe("text");
    expect(previewKind("a.sh", "application/x-sh")).toBe("text");
  });
});

describe("helpers", () => {
  it("extOf", () => {
    expect(extOf("a.tar.gz")).toBe("gz");
    expect(extOf(".hidden")).toBe("");
    expect(extOf("dir.d/file")).toBe("");
  });
  it("prettyText indents JSON only", () => {
    expect(prettyText('{"a":1}', "x.json")).toBe('{\n  "a": 1\n}');
    expect(prettyText("{bad", "x.json")).toBe("{bad");
    expect(prettyText('{"a":1}', "x.txt")).toBe('{"a":1}');
  });
  it("blobType guesses from the name", () => {
    expect(blobType("a.mov", null)).toBe("video/quicktime");
    expect(blobType("a.png", "image/png")).toBe("image/png");
    expect(blobType("a.zzz", "application/octet-stream")).toBe("application/octet-stream");
  });
  it("stepIndex wraps", () => {
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});
