// A Svelte action. The user drags an attachment out of the message list into Finder or another app.
// The file downloads into the preview cache when the pointer enters. The drag then starts from that path.
import { api } from "./api";
import { canPrefetch, dragLabel, movedEnough } from "./dragOut";
import { notify } from "./state/core.svelte";
import { t } from "./i18n.svelte";

export interface DragOutParams { url: string; name: string; size?: number | null }

const paths = new Map<string, string>();
const loading = new Map<string, Promise<string | null>>();

function prefetch(url: string, size: number | null | undefined) {
  if (paths.has(url) || loading.has(url) || !canPrefetch(size)) return;
  const p = api.fileCachePath(url)
    .then((path) => { paths.set(url, path); return path; })
    .catch(() => null)
    .finally(() => loading.delete(url));
  loading.set(url, p);
}

/** A small PNG that follows the pointer. It shows the file name. */
function dragImage(label: string): string {
  const c = document.createElement("canvas");
  const dpr = 2;
  c.width = 180 * dpr;
  c.height = 44 * dpr;
  const g = c.getContext("2d");
  if (!g) return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  g.scale(dpr, dpr);
  g.fillStyle = "rgba(40, 40, 46, 0.92)";
  g.beginPath();
  g.roundRect(1, 1, 178, 42, 10);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = "600 13px -apple-system, system-ui, sans-serif";
  g.textBaseline = "middle";
  g.fillText(label, 14, 22);
  return c.toDataURL("image/png");
}

const SKIP = "input, audio, video, .icon-btn, [role=slider]";

export function dragOut(node: HTMLElement, params: DragOutParams) {
  let p = params;
  let down: { x: number; y: number } | null = null;
  let busy = false;

  const over = () => prefetch(p.url, p.size);
  const press = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(SKIP)) return;
    down = { x: e.clientX, y: e.clientY };
    prefetch(p.url, p.size);
  };
  const move = async (e: PointerEvent) => {
    if (!down || busy || !movedEnough(down, { x: e.clientX, y: e.clientY })) return;
    down = null;
    busy = true;
    try {
      const path = paths.get(p.url) ?? (await loading.get(p.url));
      if (!path) { notify(t("logic.drag.notReady")); return; }
      await api.startFileDrag(path, dragImage(dragLabel(p.name)));
    } catch (err) {
      notify(t("logic.drag.failed", { error: String(err) }));
    } finally {
      busy = false;
    }
  };
  const end = () => { down = null; };

  node.addEventListener("pointerover", over);
  node.addEventListener("pointerdown", press);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", end);
  node.addEventListener("pointercancel", end);
  return {
    update(next: DragOutParams) { p = next; },
    destroy() {
      node.removeEventListener("pointerover", over);
      node.removeEventListener("pointerdown", press);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", end);
      node.removeEventListener("pointercancel", end);
    },
  };
}
