import { api } from "../api";
import { errText } from "../util";
import { notify } from "./core.svelte";

// ---------- files ----------

export async function downloadFile(url: string, name: string) {
  try {
    const path = await api.downloadFile(url);
    notify("Saved " + name + " to Downloads.", { label: "Open", run: () => void api.openExternal(path).catch((e) => notify(errText(e))) });
  } catch (e) {
    notify("Download failed. " + errText(e));
  }
}
