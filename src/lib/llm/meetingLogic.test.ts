import { describe, expect, it } from "vitest";
import type { MemberView, MessageView } from "../types";
import { chatLines, looksLikeMeeting, localNow, matchPeople, parseHint, triggerMessage } from "./meetingLogic";

const NOW = Date.parse("2026-12-17T10:00:00Z");
const msg = (id: string, text: string, ago = 60_000, parentId: string | null = null): MessageView =>
  ({ id, roomId: "r", parentId, authorId: "u", authorName: "Ana", text, created: new Date(NOW - ago).toISOString() }) as MessageView;
const member = (id: string, name: string, email: string | null): MemberView =>
  ({ membershipId: "m" + id, personId: id, displayName: name, email, avatar: null, isModerator: false, status: null });

describe("looksLikeMeeting", () => {
  it("needs a meeting word and a time", () => {
    expect(looksLikeMeeting("Let's meet tomorrow at 3")).toBe(true);
    expect(looksLikeMeeting("Can we have a call on Monday?")).toBe(true);
    expect(looksLikeMeeting("Treffen wir uns um 14 Uhr?")).toBe(true);
    expect(looksLikeMeeting("Der Termin ist morgen")).toBe(true);
    expect(looksLikeMeeting("Let's have a meeting")).toBe(false);
    expect(looksLikeMeeting("I will be there tomorrow")).toBe(false);
    expect(looksLikeMeeting("The meeting notes are ready.")).toBe(false);
  });
});

describe("triggerMessage", () => {
  it("finds the newest matching message", () => {
    const list = [msg("a", "Let's meet Friday"), msg("b", "ok"), msg("c", "call tomorrow at 9?")];
    expect(triggerMessage(list, NOW)?.id).toBe("c");
  });
  it("ignores old messages, replies and messages outside the window", () => {
    expect(triggerMessage([msg("a", "meet tomorrow", 7 * 3_600_000)], NOW)).toBeNull();
    expect(triggerMessage([msg("a", "meet tomorrow", 1000, "p")], NOW)).toBeNull();
    const list = [msg("a", "meet tomorrow"), msg("b", "x"), msg("c", "y"), msg("d", "z"), msg("e", "w")];
    expect(triggerMessage(list, NOW)).toBeNull();
  });
});

describe("chatLines", () => {
  it("keeps the newest eight lines with text", () => {
    const list = Array.from({ length: 12 }, (_, i) => msg("m" + i, "line " + i));
    list.push(msg("e", "  "));
    const lines = chatLines(list, (t) => t);
    expect(lines).toHaveLength(8);
    expect(lines[7]).toEqual({ author: "Ana", text: "line 11" });
  });
});

describe("localNow", () => {
  it("pads the parts", () => expect(localNow(new Date(2026, 0, 5, 9, 7))).toBe("2026-01-05 09:07"));
});

describe("parseHint", () => {
  it("reads a hint", () => {
    expect(parseHint('{"title":"Sync","date":"2026-12-18","time":"15:00","minutes":30,"people":["Ben"]}')).toEqual({ title: "Sync", date: "2026-12-18", time: "15:00", minutes: 30, people: ["Ben"] });
  });
  it("drops bad values", () => {
    expect(parseHint('{"title":"Sync","date":"tomorrow","time":"3pm","minutes":9000,"people":[1,"Ana"]}')).toEqual({ title: "Sync", date: null, time: null, minutes: null, people: ["Ana"] });
  });
  it("returns null for no meeting or bad data", () => {
    expect(parseHint("null")).toBeNull();
    expect(parseHint("nope")).toBeNull();
    expect(parseHint('{"title":" "}')).toBeNull();
  });
});

describe("matchPeople", () => {
  const members = [member("me", "Alex Morgan", "alex@x.com"), member("1", "Priya Nair", "Priya@x.com"), member("2", "Ben Hall", "ben@x.com"), member("3", "Ben Ortiz", "bo@x.com"), member("4", "No Mail", null)];
  it("matches a full name and a first name", () => {
    expect(matchPeople(["Priya", "ben hall"], members, "me")).toEqual([{ email: "priya@x.com", name: "Priya Nair" }, { email: "ben@x.com", name: "Ben Hall" }]);
  });
  it("skips an unclear first name, the user and people without email", () => {
    expect(matchPeople(["Ben", "Alex", "No"], members, "me")).toEqual([]);
  });
  it("lists a person once", () => {
    expect(matchPeople(["Priya", "Priya Nair"], members, "me")).toHaveLength(1);
  });
});
