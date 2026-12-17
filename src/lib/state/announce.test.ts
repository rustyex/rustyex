import { describe, expect, it } from "vitest";
import { canDeleteMessage, isModeratorOf, postingBlocked } from "./announce";

const group = { isDirect: false, isAnnouncementOnly: true, isModerator: false };

describe("postingBlocked", () => {
  it("blocks a member in an announcement space", () => expect(postingBlocked(group)).toBe(true));
  it("lets a moderator post", () => expect(postingBlocked({ ...group, isModerator: true })).toBe(false));
  it("lets live details override the cache", () => expect(postingBlocked(group, { isModerator: true, isAnnouncementOnly: true })).toBe(false));
  it("lets everybody post when the mode is off", () => expect(postingBlocked({ ...group, isAnnouncementOnly: false })).toBe(false));
  it("never blocks a direct space", () => expect(postingBlocked({ ...group, isDirect: true })).toBe(false));
  it("reads the mode from fresh details", () => expect(postingBlocked({ ...group, isAnnouncementOnly: false }, { isModerator: false, isAnnouncementOnly: true })).toBe(true));
});

describe("canDeleteMessage", () => {
  it("allows my own message", () => expect(canDeleteMessage(true, undefined)).toBe(true));
  it("refuses a foreign message for a member", () => expect(canDeleteMessage(false, { isDirect: false, isModerator: false })).toBe(false));
  it("allows a foreign message for a moderator", () => expect(canDeleteMessage(false, { isDirect: false, isModerator: true })).toBe(true));
  it("refuses a foreign message in a direct space", () => expect(canDeleteMessage(false, { isDirect: true, isModerator: true })).toBe(false));
});

describe("isModeratorOf", () => {
  it("defaults to false", () => expect(isModeratorOf({})).toBe(false));
});
