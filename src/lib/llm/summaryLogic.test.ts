import { describe, expect, it } from "vitest";
import type { InboxItem } from "../state/inbox";
import type { MessageView } from "../types";
import { applyJobEvent, newJob, spacesFromItems, stageLabel, type Job } from "./summaryLogic";

const item = (roomId: string, id: string, created: string, text: string, mentionsMe = false): InboxItem => ({
  roomId,
  roomTitle: "Room " + roomId,
  isDirect: false,
  mentionsMe,
  message: { id, created, text, authorName: "Ana" } as MessageView,
});

describe("applyJobEvent", () => {
  it("adopts the id of the first event and appends text", () => {
    let j = newJob("unread", "Inbox");
    j = applyJobEvent(j, { kind: "text", jobId: "j1", text: "Hello " });
    j = applyJobEvent(j, { kind: "text", jobId: "j1", text: "world" });
    expect(j).toMatchObject({ id: "j1", status: "running", text: "Hello world" });
  });

  it("ignores events of other jobs and download progress", () => {
    let j: Job = { ...newJob("unread", "x"), id: "j1" };
    expect(applyJobEvent(j, { kind: "text", jobId: "j2", text: "no" })).toBe(j);
    expect(applyJobEvent(j, { kind: "progress", downloaded: 1, total: 2 })).toBe(j);
    j = applyJobEvent(j, { kind: "done", jobId: "j1", text: "Final", saved: "a.summary.md" });
    expect(j).toMatchObject({ status: "done", text: "Final", saved: "a.summary.md" });
    expect(applyJobEvent(j, { kind: "text", jobId: "j1", text: "late" })).toBe(j);
  });

  it("ends on error and on cancel", () => {
    const j = { ...newJob("transcript", "x"), id: "j1" };
    expect(applyJobEvent(j, { kind: "error", jobId: "j1", message: "boom" })).toMatchObject({ status: "error", error: "boom" });
    expect(applyJobEvent(j, { kind: "cancelled", jobId: "j1" }).status).toBe("cancelled");
  });
});

describe("stageLabel", () => {
  it("names the step", () => {
    const run = (kind: "transcript" | "unread", done: number, total: number) =>
      stageLabel({ ...newJob(kind, "x"), status: "running", stage: { done, total } });
    expect(stageLabel(newJob("transcript", "x"))).toBe("Loading the model...");
    expect(run("transcript", 1, 4)).toBe("Reading part 2 of 3...");
    expect(run("transcript", 3, 4)).toBe("Writing the summary...");
    expect(run("unread", 1, 3)).toBe("Space 2 of 3");
    expect(run("unread", 0, 1)).toBe("");
  });
});

describe("spacesFromItems", () => {
  const label = (iso: string) => iso.slice(11, 16);
  const plain = (s: string, max: number) => s.replace(/\*\*/g, "").slice(0, max);

  it("groups by space and sorts each space oldest first", () => {
    const spaces = spacesFromItems(
      [
        item("a", "3", "2026-12-17T10:30:00Z", "Newest"),
        item("b", "2", "2026-12-17T10:20:00Z", "Other"),
        item("a", "1", "2026-12-17T10:00:00Z", "**Oldest**", true),
      ],
      label,
      plain,
    );
    expect(spaces.map((s) => s.title)).toEqual(["Room a", "Room b"]);
    expect(spaces[0].messages.map((m) => m.text)).toEqual(["Oldest", "Newest"]);
    expect(spaces[0].messages[0]).toMatchObject({ author: "Ana", time: "10:00", mentionsMe: true });
  });

  it("drops messages without text and spaces without messages", () => {
    expect(spacesFromItems([item("a", "1", "2026-12-17T10:00:00Z", "  ")], label, plain)).toEqual([]);
  });

  it("cuts long messages", () => {
    const [s] = spacesFromItems([item("a", "1", "2026-12-17T10:00:00Z", "x".repeat(5000))], label, plain);
    expect(s.messages[0].text.length).toBe(1000);
  });
});
