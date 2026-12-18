// The local contacts list. Contacts and groups stay in local storage on this Mac.
import { api, isTauri } from "../api";
import { t } from "../i18n.svelte";
import { addContact, createGroup, deleteGroup, parseBook, removeContact, renameGroup, toggleGroup, type ContactBook, type Result } from "../contacts";
import { DEMO_BOOK } from "../mock/contacts";
import type { PersonView } from "../types";
import { notify } from "./core.svelte";
import { setPresence } from "./presence.svelte";

const KEY = "rustyex.contacts";

function read(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function initial(): ContactBook {
  const raw = read();
  // The demo build starts with a few contacts. A real run starts empty.
  if (raw === null && !isTauri) return DEMO_BOOK();
  return parseBook(raw);
}

export const contacts = $state<{ book: ContactBook; query: string }>({ book: initial(), query: "" });

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(contacts.book)); } catch { /* The list stays for this session. */ }
}

/** Applies a result. Shows the error and returns false when it failed. */
function apply(r: Result): boolean {
  if (!r.ok) { notify(r.error); return false; }
  contacts.book = r.book;
  save();
  return true;
}

export const isContact = (personId: string | null | undefined) => !!personId && contacts.book.contacts.some((c) => c.id === personId);

export function addPersonToContacts(p: Pick<PersonView, "id" | "displayName" | "email" | "avatar">, groupIds: string[] = []): boolean {
  const ok = apply(addContact(contacts.book, { id: p.id, name: p.displayName, email: p.email, avatar: p.avatar }, groupIds));
  if (ok) void refreshContactPresence();
  return ok;
}

export function removeFromContacts(id: string) {
  const before = contacts.book;
  const gone = before.contacts.find((c) => c.id === id);
  contacts.book = removeContact(before, id);
  save();
  if (gone) notify(t("notice.contacts.removed", { name: gone.name }), { label: t("common.undo"), run: () => { contacts.book = before; save(); } });
}

export function addGroup(name: string): boolean {
  return apply(createGroup(contacts.book, name, "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)));
}

export function renameContactGroup(id: string, name: string): boolean {
  return apply(renameGroup(contacts.book, id, name));
}

export function removeGroup(id: string) {
  const before = contacts.book;
  const gone = before.groups.find((g) => g.id === id);
  contacts.book = deleteGroup(before, id);
  save();
  if (gone) notify(t("notice.contacts.groupDeleted", { name: gone.name }), { label: t("common.undo"), run: () => { contacts.book = before; save(); } });
}

export function toggleContactGroup(contactId: string, groupId: string) {
  contacts.book = toggleGroup(contacts.book, contactId, groupId);
  save();
}

/** Reads the presence of all contacts in batched calls. Presence is optional, so errors stay silent. */
export async function refreshContactPresence() {
  const ids = contacts.book.contacts.map((c) => c.id);
  if (ids.length === 0) return;
  try { setPresence(await api.peopleStatus(ids)); } catch { /* presence is optional */ }
}
