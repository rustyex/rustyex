// Create, rename and delete folders. A folder is the folder field of its rooms. Folders stay on this computer.
import { app, notify } from "./core.svelte";
import { t } from "../i18n.svelte";
import { checkFolderName, allFolders, roomsInFolder } from "./filters";
import { filters, setEmptyFolders } from "./filters.svelte";
import { setPrefs } from "./spaces.svelte";

const names = () => allFolders(app.rooms, filters.emptyFolders);

/** Creates an empty folder. Returns an error text, or null. */
export function createFolder(name: string): string | null {
  const r = checkFolderName(name, names());
  if (!r.ok) return r.error;
  setEmptyFolders([...filters.emptyFolders, r.name]);
  return null;
}

/** Renames a folder and moves its rooms. Returns an error text, or null. */
export async function renameFolder(from: string, to: string): Promise<string | null> {
  const r = checkFolderName(to, names(), from);
  if (!r.ok) return r.error;
  if (r.name === from) return null;
  const ids = roomsInFolder(app.rooms, from);
  setEmptyFolders(filters.emptyFolders.filter((f) => f !== from).concat(ids.length === 0 ? [r.name] : []));
  if (filters.folder === from) filters.folder = r.name;
  await Promise.all(ids.map((id) => setPrefs(id, { folder: r.name })));
  return null;
}

/** Deletes a folder. Its rooms stay and lose the folder. The toast can undo it. */
export async function deleteFolder(name: string) {
  const ids = roomsInFolder(app.rooms, name);
  const wasEmpty = filters.emptyFolders.includes(name);
  setEmptyFolders(filters.emptyFolders.filter((f) => f !== name));
  if (filters.folder === name) filters.folder = null;
  await Promise.all(ids.map((id) => setPrefs(id, { folder: null })));
  notify(t("notice.folders.deleted", { name }), {
    label: t("common.undo"),
    run: () => {
      if (wasEmpty || ids.length === 0) setEmptyFolders([...filters.emptyFolders, name]);
      void Promise.all(ids.map((id) => setPrefs(id, { folder: name })));
    },
  });
}
