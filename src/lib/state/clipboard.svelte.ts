import { notify } from "./core.svelte";
import { t } from "../i18n.svelte";

// ---------- clipboard ----------

/** Copies text and shows the toast "Copied". */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    if (!ok) { notify(t("notice.clipboard.fail")); return; }
  }
  notify(t("notice.clipboard.copied"));
}
