import { describe, expect, it } from "vitest";
import type { MessageView } from "../types";
import { exportFileName, exportFiles, toJson, toMarkdown } from "./exportSpace";

const base = { roomId: "r", authorAvatar: null, html: null, isMine: false, replyCount: 0, mentionsMe: false, threadUnread: 0, lastReplyAt: null, lastReplyAuthor: null, lastReplyPreview: null, replyAuthors: [], parentAuthor: null, parentPreview: null };
const m = (o: Partial<MessageView>): MessageView => ({ ...base, id: "m", parentId: null, authorId: "u1", authorName: "Priya", text: "hi", files: [], created: new Date(2026, 2, 5, 9, 4).toISOString(), edited: false, ...o }) as MessageView;
const at = new Date(2026, 2, 6, 8, 0);

describe("export", () => {
  it("writes day headings, authors and text", () => {
    const md = toMarkdown("Platform", [m({ id: "a", text: "Morning" }), m({ id: "b", authorName: "Jonas", text: "Hello", created: new Date(2026, 2, 6, 7, 0).toISOString() })], {}, at);
    expect(md).toContain("# Platform");
    expect(md).toContain("2 messages.");
    expect(md).toContain("## 2026-03-05");
    expect(md).toContain("## 2026-03-06");
    expect(md).toContain("**Priya** 09:04");
    expect(md).toContain("**Jonas** 07:00");
  });
  it("keeps files as links", () => {
    const md = toMarkdown("P", [m({ files: ["https://files.example.com/v1/contents/abc/My%20Plan.pdf"], text: "" })], {}, at);
    expect(md).toContain("- [My Plan.pdf](https://files.example.com/v1/contents/abc/My%20Plan.pdf)");
  });
  it("prefers a known file name", () => {
    expect(exportFiles(m({ files: ["https://x/y"] }), { "https://x/y": "Plan.pdf" })[0].name).toBe("Plan.pdf");
  });
  it("marks edits and replies", () => {
    const md = toMarkdown("P", [m({ id: "a" }), m({ id: "b", parentId: "a", authorName: "Jonas", edited: true })], {}, at);
    expect(md).toContain("**Jonas** 09:04 (edited) (reply to Priya)");
  });
  it("writes valid JSON with every message", () => {
    const json = JSON.parse(toJson("P", "r1", [m({ id: "a", files: ["https://x/f.txt"] }), m({ id: "b", parentId: "a" })], {}, at));
    expect(json.space).toEqual({ id: "r1", title: "P" });
    expect(json.messageCount).toBe(2);
    expect(json.messages[0].files).toEqual([{ url: "https://x/f.txt", name: "f.txt" }]);
    expect(json.messages[1].parentId).toBe("a");
  });
  it("builds a safe file name", () => {
    expect(exportFileName("A/B: C", "md", at)).toBe("A-B- C 2026-03-06.md");
    expect(exportFileName("", "json", at)).toBe("space 2026-03-06.json");
  });
});
