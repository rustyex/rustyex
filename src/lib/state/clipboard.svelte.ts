import { notify } from "./core.svelte";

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
    if (!ok) { notify("Could not copy."); return; }
  }
  notify("Copied");
}
