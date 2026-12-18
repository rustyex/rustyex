import { describe, expect, it } from "vitest";
import { favoriteSplit } from "./favorites";

describe("favoriteSplit", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

  it("moves starred items out and keeps the order", () => {
    const s = favoriteSplit(list, new Set(["c", "a"]));
    expect(s.fav.map((x) => x.id)).toEqual(["a", "c"]);
    expect(s.rest.map((x) => x.id)).toEqual(["b", "d"]);
  });

  it("ignores ids that are not in the list", () => {
    const s = favoriteSplit(list, new Set(["z"]));
    expect(s.fav).toEqual([]);
    expect(s.rest).toHaveLength(4);
  });
});
