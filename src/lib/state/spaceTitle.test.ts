import { describe, expect, it } from "vitest";
import { displayTitle, generalFirst, generalRoomOf, isGeneralSpace, isKnownGeneral, setGeneralLookup, teamInitials } from "./spaceTitle";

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

describe("General space from the SDK", () => {
  const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const roomId = (uuid: string) => b64(`ciscospark://us/ROOM/${uuid}`);
  const room = (id: string, title: string) => ({ id, title, teamId: "t1", teamName: "Platform" });
  const general = "11111111-1111-1111-1111-111111111111";

  it("compares a REST id and a uuid", () => {
    expect(isKnownGeneral(roomId(general), general)).toBe(true);
    expect(isKnownGeneral(roomId(general), roomId(general))).toBe(true);
    expect(isKnownGeneral(roomId("22222222-2222-2222-2222-222222222222"), general)).toBe(false);
  });

  it("marks the room that the SDK names, whatever its title", () => {
    setGeneralLookup((t) => (t === "t1" ? general : undefined));
    try {
      expect(isGeneralSpace(room(roomId(general), "Platform team"))).toBe(true);
      expect(displayTitle(room(roomId(general), "Platform team"))).toBe("General");
    } finally { setGeneralLookup(null); }
  });

  it("does not treat a title match as General when the SDK names another room", () => {
    setGeneralLookup(() => general);
    try {
      expect(isGeneralSpace(room(roomId("22222222-2222-2222-2222-222222222222"), "Platform"))).toBe(false);
    } finally { setGeneralLookup(null); }
  });

  it("falls back to the title when the SDK does not know the team", () => {
    setGeneralLookup(() => undefined);
    try {
      expect(isGeneralSpace(room("x", "Platform"))).toBe(true);
      expect(isGeneralSpace(room("x", "Other"))).toBe(false);
    } finally { setGeneralLookup(null); }
  });

  it("finds the General room of a team", () => {
    const rooms = [room("a", "Incidents"), room("b", "Platform")];
    expect(generalRoomOf(rooms, "t1")?.id).toBe("b");
    expect(generalRoomOf(rooms, "t9")).toBeUndefined();
  });
});
