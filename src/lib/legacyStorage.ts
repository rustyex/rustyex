// Copies the local storage keys of the old name rustex to the name rustyex.
// This module runs when it is imported. main.ts imports it first, before any store reads a key.

const OLD = "rustex.";
const NEW = "rustyex.";

interface KeyStore {
  readonly length: number;
  key(i: number): string | null;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** Copies each old key to the new key when the new key is missing. Returns the number of copies. */
export function migrateLegacyKeys(store: KeyStore): number {
  let copied = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(OLD)) keys.push(k);
    }
    for (const k of keys) {
      const next = NEW + k.slice(OLD.length);
      if (store.getItem(next) !== null) continue;
      const v = store.getItem(k);
      if (v === null) continue;
      store.setItem(next, v);
      copied++;
    }
  } catch { /* Storage is not available. */ }
  return copied;
}

if (typeof localStorage !== "undefined") migrateLegacyKeys(localStorage);
