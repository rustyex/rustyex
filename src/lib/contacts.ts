// Pure logic of the local contacts list. Contacts and groups stay on this Mac. Webex does not know them.
import { t } from "./i18n.svelte";

export interface Contact {
  /** Person id of Webex. */
  id: string;
  name: string;
  email: string | null;
  avatar: string | null;
  /** Ids of the groups that hold the contact. */
  groups: string[];
}

export interface ContactGroup { id: string; name: string }

export interface ContactBook { contacts: Contact[]; groups: ContactGroup[] }

export const MAX_CONTACTS = 500;
export const MAX_GROUPS = 30;
export const MAX_GROUP_NAME = 40;

export const emptyBook = (): ContactBook => ({ contacts: [], groups: [] });

/** Reads the stored text. Bad data gives an empty book, bad entries are dropped. */
export function parseBook(raw: string | null): ContactBook {
  if (!raw) return emptyBook();
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return emptyBook(); }
  if (!v || typeof v !== "object") return emptyBook();
  const o = v as { contacts?: unknown; groups?: unknown };
  const groups: ContactGroup[] = [];
  for (const g of Array.isArray(o.groups) ? o.groups : []) {
    const x = g as Partial<ContactGroup> | null;
    if (!x || typeof x.id !== "string" || typeof x.name !== "string") continue;
    const name = cleanName(x.name);
    if (name && !groups.some((y) => y.id === x.id) && groups.length < MAX_GROUPS) groups.push({ id: x.id, name });
  }
  const contacts: Contact[] = [];
  for (const c of Array.isArray(o.contacts) ? o.contacts : []) {
    const x = c as Partial<Contact> | null;
    if (!x || typeof x.id !== "string" || typeof x.name !== "string" || !x.id) continue;
    if (contacts.some((y) => y.id === x.id) || contacts.length >= MAX_CONTACTS) continue;
    const ids = Array.isArray(x.groups) ? x.groups.filter((id): id is string => typeof id === "string" && groups.some((g) => g.id === id)) : [];
    contacts.push({ id: x.id, name: x.name, email: typeof x.email === "string" ? x.email : null, avatar: typeof x.avatar === "string" ? x.avatar : null, groups: [...new Set(ids)] });
  }
  return { contacts, groups };
}

export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_GROUP_NAME);
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

export type Result = { ok: true; book: ContactBook } | { ok: false; error: string };

/** Adds a person. A person that is already there keeps the entry. */
export function addContact(book: ContactBook, person: { id: string; name: string; email: string | null; avatar: string | null }, groupIds: string[] = []): Result {
  if (!person.id) return { ok: false, error: t("logic.contacts.noId") };
  if (book.contacts.some((c) => c.id === person.id)) return { ok: false, error: t("logic.contacts.already", { name: person.name }) };
  if (book.contacts.length >= MAX_CONTACTS) return { ok: false, error: t("logic.contacts.full", { max: MAX_CONTACTS }) };
  const groups = groupIds.filter((id) => book.groups.some((g) => g.id === id));
  return { ok: true, book: { ...book, contacts: [...book.contacts, { id: person.id, name: person.name, email: person.email, avatar: person.avatar, groups }] } };
}

export function removeContact(book: ContactBook, id: string): ContactBook {
  return { ...book, contacts: book.contacts.filter((c) => c.id !== id) };
}

/** Creates a group. The name must be new, ignoring case. */
export function createGroup(book: ContactBook, name: string, id: string): Result {
  const n = cleanName(name);
  if (!n) return { ok: false, error: t("logic.contacts.groupName") };
  if (book.groups.length >= MAX_GROUPS) return { ok: false, error: t("logic.contacts.groupLimit", { max: MAX_GROUPS }) };
  if (book.groups.some((g) => g.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: t("logic.contacts.groupExists") };
  return { ok: true, book: { ...book, groups: [...book.groups, { id, name: n }] } };
}

export function renameGroup(book: ContactBook, id: string, name: string): Result {
  const n = cleanName(name);
  if (!n) return { ok: false, error: t("logic.contacts.groupName") };
  if (book.groups.some((g) => g.id !== id && g.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: t("logic.contacts.groupExists") };
  return { ok: true, book: { ...book, groups: book.groups.map((g) => (g.id === id ? { ...g, name: n } : g)) } };
}

/** Deletes a group. Its contacts stay in the list. */
export function deleteGroup(book: ContactBook, id: string): ContactBook {
  return { groups: book.groups.filter((g) => g.id !== id), contacts: book.contacts.map((c) => (c.groups.includes(id) ? { ...c, groups: c.groups.filter((x) => x !== id) } : c)) };
}

/** Puts a contact into a group or takes it out. */
export function toggleGroup(book: ContactBook, contactId: string, groupId: string): ContactBook {
  if (!book.groups.some((g) => g.id === groupId)) return book;
  return {
    ...book,
    contacts: book.contacts.map((c) => (c.id !== contactId ? c : { ...c, groups: c.groups.includes(groupId) ? c.groups.filter((x) => x !== groupId) : [...c.groups, groupId] })),
  };
}

export interface Section { id: string | null; name: string; contacts: Contact[] }

/** True when the contact matches the query in the name or the email. */
export function matches(c: Contact, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || c.name.toLowerCase().includes(q) || (c.email ?? "").toLowerCase().includes(q);
}

/**
 * The sections of the list. Each group comes first in the order of creation, then Other contacts.
 * A contact in two groups shows in both. With a query, sections without a match are left out.
 */
export function sections(book: ContactBook, query = ""): Section[] {
  const out: Section[] = book.groups.map((g) => ({ id: g.id, name: g.name, contacts: book.contacts.filter((c) => c.groups.includes(g.id) && matches(c, query)).sort(byName) }));
  const other = book.contacts.filter((c) => c.groups.length === 0 && matches(c, query)).sort(byName);
  if (other.length > 0) out.push({ id: null, name: t("logic.contacts.rest"), contacts: other });
  return query.trim() ? out.filter((s) => s.contacts.length > 0) : out;
}
