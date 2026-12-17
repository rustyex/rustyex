import { describe, expect, it } from "vitest";
import { firstName, suggestName } from "./nameSuggest";

describe("firstName", () => {
  it("takes the first word", () => expect(firstName("Anna Schmidt")).toBe("Anna"));
  it("reads Last, First", () => expect(firstName("Schmidt, Anna")).toBe("Anna"));
  it("rejects an email or a number", () => {
    expect(firstName("anna@example.com")).toBeNull();
    expect(firstName("42")).toBeNull();
    expect(firstName("")).toBeNull();
  });
  it("keeps accents", () => expect(firstName("Zoë Braun")).toBe("Zoë"));
});

describe("suggestName", () => {
  it("suggests after Hi, Hello and Hallo", () => {
    expect(suggestName("Hi ", "Anna Schmidt")).toBe("Anna");
    expect(suggestName("hello ", "Anna Schmidt")).toBe("Anna");
    expect(suggestName("Hallo ", "Anna Schmidt")).toBe("Anna");
  });
  it("completes a typed start", () => {
    expect(suggestName("Hi An", "Anna Schmidt")).toBe("na");
    expect(suggestName("Hi an", "Anna Schmidt")).toBe("na");
  });
  it("gives nothing for a full name or another name", () => {
    expect(suggestName("Hi Anna", "Anna Schmidt")).toBeNull();
    expect(suggestName("Hi Bob", "Anna Schmidt")).toBeNull();
  });
  it("needs the greeting at the start and a space", () => {
    expect(suggestName("Hi", "Anna Schmidt")).toBeNull();
    expect(suggestName("Oh hi ", "Anna Schmidt")).toBeNull();
    expect(suggestName("Hi Anna, how", "Anna Schmidt")).toBeNull();
    expect(suggestName("Hiya ", "Anna Schmidt")).toBeNull();
  });
});
