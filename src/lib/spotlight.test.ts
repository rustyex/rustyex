import { describe, expect, it } from "vitest";
import { buildEntries, diffEntries, type Indexed } from "./spotlight";

const room = (o: Partial<Parameters<typeof buildEntries>[0][number]> & { id: string }) => ({
  title: o.id, isDirect: false, teamId: null, teamName: null, personId: null, personEmail: null, description: null, ...o,
});

describe("buildEntries", () => {
  it("makes a space entry with the team name", () => {
    const e = buildEntries([room({ id: "r1", title: "Design", teamName: "Platform" })], []);
    expect(e).toEqual([{ kind: "space", id: "r1", title: "Design", subtitle: "Space in Platform" }]);
  });
  it("adds the description of a space", () => {
    const e = buildEntries([room({ id: "r1", title: "Design", description: " Weekly sync " })], []);
    expect(e[0].subtitle).toBe("Space. Weekly sync");
  });
  it("turns a direct space into a person", () => {
    const e = buildEntries([room({ id: "r2", title: "Priya Nair", isDirect: true, personId: "p1", personEmail: "priya@example.com" })], []);
    expect(e).toEqual([{ kind: "person", id: "p1", title: "Priya Nair", subtitle: "priya@example.com" }]);
  });
  it("skips a direct space without a person id", () => {
    expect(buildEntries([room({ id: "r2", title: "X", isDirect: true })], [])).toEqual([]);
  });
  it("lists a person once when a contact and a direct space match", () => {
    const e = buildEntries([room({ id: "r2", title: "Priya Nair", isDirect: true, personId: "p1" })], [{ id: "p1", name: "Priya N.", email: null }]);
    expect(e).toHaveLength(1);
    expect(e[0].title).toBe("Priya Nair");
  });
  it("uses the title function and skips empty titles", () => {
    const e = buildEntries([room({ id: "r1", title: "x" }), room({ id: "r3", title: "  " })], [], (r) => (r.id === "r1" ? "General" : r.title));
    expect(e.map((x) => x.title)).toEqual(["General"]);
  });
});

describe("diffEntries", () => {
  const a = { kind: "space" as const, id: "a", title: "A", subtitle: "" };
  const b = { kind: "person" as const, id: "b", title: "B", subtitle: "b@example.com" };
  it("adds everything to an empty index", () => {
    const d = diffEntries(new Map(), [a, b]);
    expect(d.upsert).toEqual([a, b]);
    expect(d.remove).toEqual([]);
  });
  it("finds nothing to do when the entries match", () => {
    const first = diffEntries(new Map(), [a, b]);
    const d = diffEntries(first.next, [a, b]);
    expect(d.upsert).toEqual([]);
    expect(d.remove).toEqual([]);
  });
  it("finds a changed title and a removed item", () => {
    const first = diffEntries(new Map(), [a, b]);
    const d = diffEntries(first.next, [{ ...a, title: "A2" }]);
    expect(d.upsert).toEqual([{ ...a, title: "A2" }]);
    expect(d.remove).toEqual([{ kind: "person", id: "b" }]);
  });
  it("keeps colons inside an id", () => {
    const indexed: Indexed = new Map([["space:x:y", "t\n"]]);
    expect(diffEntries(indexed, []).remove).toEqual([{ kind: "space", id: "x:y" }]);
  });
});
