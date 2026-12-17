import { describe, expect, it } from "vitest";
import { displayTitle, generalFirst, isGeneralSpace, teamInitials } from "./spaceTitle";

const r = (title: string, teamId: string | null, teamName: string | null) => ({ title, teamId, teamName });

describe("isGeneralSpace", () => {
  it("matches a team space titled like its team", () => {
    expect(isGeneralSpace(r("LS3_team", "t1", "LS3_team"))).toBe(true);
    expect(isGeneralSpace(r("ls3_TEAM", "t1", "LS3_team"))).toBe(true);
  });
  it("does not match other team spaces", () => {
    expect(isGeneralSpace(r("Platform incidents", "t1", "Platform"))).toBe(false);
  });
  it("does not match a space without a team", () => {
    expect(isGeneralSpace(r("Design", null, null))).toBe(false);
    expect(isGeneralSpace(r("Design", null, "Design"))).toBe(false);
  });
});

describe("displayTitle", () => {
  it("shows General for the default space", () => {
    expect(displayTitle(r("LS3_team", "t1", "LS3_team"))).toBe("General");
  });
  it("keeps other titles", () => {
    expect(displayTitle(r("Mobile QA", "t2", "Mobile"))).toBe("Mobile QA");
  });
});

describe("generalFirst", () => {
  it("puts General first and keeps the rest in order", () => {
    const list = [r("B", "t", "Team"), r("Team", "t", "Team"), r("A", "t", "Team")];
    expect(generalFirst(list).map((x) => x.title)).toEqual(["Team", "B", "A"]);
  });
});

describe("teamInitials", () => {
  it("builds two letters", () => {
    expect(teamInitials("LS3_team")).toBe("LT");
    expect(teamInitials("Platform")).toBe("PL");
    expect(teamInitials("Design Systems Guild")).toBe("DG");
    expect(teamInitials("")).toBe("?");
    expect(teamInitials("__")).toBe("?");
  });
});
