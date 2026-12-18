import { api } from "../api";
import { errText } from "../util";
import { t } from "../i18n.svelte";
import { app, notify } from "./core.svelte";
import type { ViewerItem } from "./core.svelte";

// ---------- files ----------

export async function downloadFile(url: string, name: string) {
  try {
    const path = await api.downloadFile(url);
    notify(t("notice.files.saved", { name }), { label: t("notice.open"), run: () => void api.openExternal(path).catch((e) => notify(errText(e))) });
  } catch (e) {
    notify(t("notice.files.fail", { error: errText(e) }));
  }
}

/** Opens the file viewer on `items[index]`. */
export function openViewer(items: ViewerItem[], index = 0) {
  if (items.length === 0) return;
  app.menu = null;
  app.personMenu = null;
  app.viewer = { items, index: Math.max(0, Math.min(index, items.length - 1)) };
}
