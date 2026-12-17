import { describe, expect, it } from "vitest";
import { addContact, createGroup, deleteGroup, emptyBook, MAX_CONTACTS, parseBook, removeContact, renameGroup, sections, toggleGroup, type ContactBook } from "./contacts";

const person = (id: string, name = id) => ({ id, name, email: id + "@x.com", avatar: null });
const ok = (r: ReturnType<typeof addContact>): ContactBook => { if (!r.ok) throw new Error(r.error); return r.book; };

describe("contacts", () => {
  it("adds a person once", () => {
    const b = ok(addContact(emptyBook(), person("a", "Ana")));
    const again = addContact(b, person("a", "Ana"));
    expect(again.ok).toBe(false);
    expect(b.contacts).toHaveLength(1);
  });
  it("refuses a person without id and respects the limit", () => {
    expect(addContact(emptyBook(), person("")).ok).toBe(false);
    const full: ContactBook = { groups: [], contacts: Array.from({ length: MAX_CONTACTS }, (_, i) => ({ ...person("p" + i), groups: [] })) };
    expect(addContact(full, person("new")).ok).toBe(false);
  });
  it("removes a person", () => {
    const b = ok(addContact(emptyBook(), person("a")));
    expect(removeContact(b, "a").contacts).toEqual([]);
  });
});

describe("groups", () => {
  it("creates groups with unique clean names", () => {
    let b = emptyBook();
    const r = createGroup(b, "  Core   team ", "g1");
    expect(r.ok && r.book.groups[0].name).toBe("Core team");
    b = ok(r);
    expect(createGroup(b, "core TEAM", "g2").ok).toBe(false);
    expect(createGroup(b, "   ", "g3").ok).toBe(false);
  });
  it("renames a group", () => {
    const b = ok(createGroup(ok(createGroup(emptyBook(), "A", "g1")), "B", "g2"));
    expect(renameGroup(b, "g1", "B").ok).toBe(false);
    expect(renameGroup(b, "g1", "A").ok).toBe(true);
    const r = renameGroup(b, "g1", "Alpha");
    expect(r.ok && r.book.groups.map((g) => g.name)).toEqual(["Alpha", "B"]);
  });
  it("puts a contact in a group and out again", () => {
    let b = ok(addContact(ok(createGroup(emptyBook(), "A", "g1")), person("a")));
    b = toggleGroup(b, "a", "g1");
    expect(b.contacts[0].groups).toEqual(["g1"]);
    b = toggleGroup(b, "a", "g1");
    expect(b.contacts[0].groups).toEqual([]);
    expect(toggleGroup(b, "a", "nope")).toBe(b);
  });
  it("deletes a group and keeps its contacts", () => {
    let b = ok(addContact(ok(createGroup(emptyBook(), "A", "g1")), person("a"), ["g1"]));
    b = deleteGroup(b, "g1");
    expect(b.groups).toEqual([]);
    expect(b.contacts[0].groups).toEqual([]);
  });
});

describe("sections", () => {
  const book = (): ContactBook => {
    let b = ok(createGroup(ok(createGroup(emptyBook(), "Team", "g1")), "Friends", "g2"));
    b = ok(addContact(b, person("z", "Zed"), ["g1"]));
    b = ok(addContact(b, person("a", "Ana"), ["g1", "g2"]));
    b = ok(addContact(b, person("m", "Max")));
    return b;
  };
  it("lists groups in creation order, then other contacts, sorted by name", () => {
    const s = sections(book());
    expect(s.map((x) => x.name)).toEqual(["Team", "Friends", "Other contacts"]);
    expect(s[0].contacts.map((c) => c.name)).toEqual(["Ana", "Zed"]);
    expect(s[1].contacts.map((c) => c.name)).toEqual(["Ana"]);
    expect(s[2].contacts.map((c) => c.name)).toEqual(["Max"]);
  });
  it("shows empty groups without a query and hides them with one", () => {
    const b = ok(createGroup(emptyBook(), "Empty", "g1"));
    expect(sections(b)).toHaveLength(1);
    expect(sections(b, "x")).toHaveLength(0);
  });
  it("filters by name and email", () => {
    expect(sections(book(), "max").map((s) => s.name)).toEqual(["Other contacts"]);
    expect(sections(book(), "z@x").flatMap((s) => s.contacts.map((c) => c.id))).toEqual(["z"]);
  });
});

describe("parseBook", () => {
  it("round trips", () => {
    const b = ok(addContact(ok(createGroup(emptyBook(), "A", "g1")), person("a"), ["g1"]));
    expect(parseBook(JSON.stringify(b))).toEqual(b);
  });
  it("survives bad data", () => {
    expect(parseBook(null)).toEqual(emptyBook());
    expect(parseBook("nope")).toEqual(emptyBook());
    expect(parseBook("[]")).toEqual(emptyBook());
    const raw = JSON.stringify({ groups: [{ id: "g1", name: "A" }, { id: "g1", name: "B" }, 5], contacts: [{ id: "a", name: "Ana", groups: ["g1", "gx", "g1"] }, { id: "a", name: "Dup" }, { name: "No id" }] });
    const b = parseBook(raw);
    expect(b.groups).toEqual([{ id: "g1", name: "A" }]);
    expect(b.contacts).toEqual([{ id: "a", name: "Ana", email: null, avatar: null, groups: ["g1"] }]);
  });
});
