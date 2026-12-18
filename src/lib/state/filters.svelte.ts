// State of saved room filters, the folder filter and empty folders. They stay on this computer.
import { app, notify } from "./core.svelte";
import { t } from "../i18n.svelte";
import { cleanName, isDefaultCriteria, parseFilters, parseFolders, sameCriteria, suggestName, type FilterCriteria, type SavedFilter } from "./filters";

const FILTERS_KEY = "rustyex.savedFilters";
const FOLDERS_KEY = "rustyex.folders";

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

export const filters = $state({
  saved: parseFilters(read(FILTERS_KEY)),
  /** Shows only the rooms of this folder. */
  folder: null as string | null,
  /** Folders that have no room yet. */
  emptyFolders: parseFolders(read(FOLDERS_KEY)),
});

/** What the room list shows now. */
export const currentCriteria = (): FilterCriteria => ({ chip: app.chip, folder: filters.folder, query: app.roomFilter });

/** The saved filter that matches the room list now, if any. */
export const activeFilter = () => filters.saved.find((f) => sameCriteria(f, currentCriteria())) ?? null;

/** True when the list is filtered and no saved filter has these criteria. */
export const canSaveFilter = () => !isDefaultCriteria(currentCriteria()) && !activeFilter();

export function applyFilter(f: FilterCriteria) {
  app.chip = f.chip;
  app.roomFilter = f.query;
  filters.folder = f.folder;
}

export function clearFilter() {
  applyFilter({ chip: "all", folder: null, query: "" });
}

/** Saves the current list filter. Returns false when the name is empty or taken. */
export function saveCurrentFilter(name: string): boolean {
  const c = currentCriteria();
  const n = cleanName(name || suggestName(c), filters.saved.map((f) => f.name));
  if (!n) { notify(t("notice.filters.name")); return false; }
  filters.saved = [...filters.saved, { id: "f" + Date.now().toString(36), name: n, ...c }];
  write(FILTERS_KEY, filters.saved);
  return true;
}

export function deleteFilter(id: string) {
  filters.saved = filters.saved.filter((f) => f.id !== id);
  write(FILTERS_KEY, filters.saved);
}

export function setEmptyFolders(names: string[]) {
  filters.emptyFolders = names;
  write(FOLDERS_KEY, names);
}

export type { SavedFilter };
