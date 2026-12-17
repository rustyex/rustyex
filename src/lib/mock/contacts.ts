// Demo contacts for the browser build. The people match src/lib/mock/core.ts.
import { createGroup, addContact, emptyBook, type ContactBook } from "../contacts";
import { PEOPLE } from "./core";

/** A contact list with two groups. A run in the browser without Tauri starts with it. */
export function DEMO_BOOK(): ContactBook {
  let b = emptyBook();
  const step = (r: { ok: true; book: ContactBook } | { ok: false; error: string }) => { if (r.ok) b = r.book; };
  step(createGroup(b, "Platform team", "g-platform"));
  step(createGroup(b, "Friends", "g-friends"));
  const by = (id: string) => PEOPLE.find((p) => p.id === id)!;
  const add = (id: string, groups: string[]) => {
    const p = by(id);
    step(addContact(b, { id: p.id, name: p.displayName, email: p.email, avatar: p.avatar }, groups));
  };
  add("u-1", ["g-platform"]);
  add("u-2", ["g-platform"]);
  add("u-4", ["g-platform", "g-friends"]);
  add("u-6", ["g-friends"]);
  add("u-3", []);
  return b;
}
