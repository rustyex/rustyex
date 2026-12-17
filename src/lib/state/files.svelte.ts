import { api } from "../api";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import type { ViewerItem } from "./core.svelte";

// ---------- files ----------

export async function downloadFile(url: string, name: string) {
  try {
    const path = await api.downloadFile(url);
    notify("Saved " + name + " to Downloads.", { label: "Open", run: () => void api.openExternal(path).catch((e) => notify(errText(e))) });
  } catch (e) {
    notify("Download failed. " + errText(e));
  }
}

/** Opens the file viewer on `items[index]`. */
export function openViewer(items: ViewerItem[], index = 0) {
  if (items.length === 0) return;
  app.menu = null;
  app.personMenu = null;
  app.viewer = { items, index: Math.max(0, Math.min(index, items.length - 1)) };
}
