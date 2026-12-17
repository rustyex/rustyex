import { describe, expect, it } from "vitest";
import { askKeywords, askScore, splitCitations } from "./askLogic";

describe("splitCitations", () => {
  it("turns [n] into cites and keeps the text", () => {
    expect(splitCitations("Ana ships it [1]. Ben agrees [2].", 2)).toEqual([
      { kind: "text", text: "Ana ships it " },
      { kind: "cite", n: 1 },
      { kind: "text", text: ". Ben agrees " },
      { kind: "cite", n: 2 },
      { kind: "text", text: "." },
    ]);
  });

  it("reads lists and joins two cites", () => {
    const s = splitCitations("Both [2, 3][1]", 3);
    expect(s.filter((x) => x.kind === "cite").map((x) => (x as { n: number }).n)).toEqual([2, 3, 1]);
  });

  it("leaves numbers outside the list as plain text", () => {
    expect(splitCitations("See [0] and [9] and [x].", 3)).toEqual([{ kind: "text", text: "See [0] and [9] and [x]." }]);
    expect(splitCitations("", 3)).toEqual([]);
  });
});

describe("askKeywords", () => {
  it("drops filler and cuts endings", () => {
    expect(askKeywords("What did Ben say about the deployed release 2.14?")).toEqual(["ben", "deploy", "release", "2.14"]);
    expect(askKeywords("Wer hat die Migration verschoben?")).toEqual(["migration", "verschob"]);
    expect(askKeywords("what is it?")).toEqual([]);
  });

  it("limits the count", () => {
    expect(askKeywords("alpha beta gamma delta epsilon zeta theta kappa lambda omega")).toHaveLength(8);
  });
});

describe("askScore", () => {
  it("counts each keyword once", () => {
    expect(askScore("The Deploy deploy is late", ["deploy", "ticket"])).toBe(1);
    expect(askScore("deploying the ticket", ["deploy", "ticket"])).toBe(2);
  });
});
