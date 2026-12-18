<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
  import Icon from "../Icon.svelte";
  import { errText } from "../util";
  import { t } from "../i18n.svelte";

  let { data, name }: { data: Uint8Array; name: string } = $props();

  const MIN = 0.25;
  const MAX = 5;
  let sizes = $state<{ w: number; h: number }[]>([]);
  let scale = $state(1);
  let fitMode = $state(true);
  let current = $state(1);
  let pageInput = $state("1");
  let error = $state("");
  let loading = $state(true);
  let scroller: HTMLDivElement;
  let slots = $state<HTMLDivElement[]>([]);
  let canvases = $state<HTMLCanvasElement[]>([]);
  const visible = new Set<number>();
  const drawn = new Map<number, number>();
  const tasks = new Map<number, RenderTask>();
  let doc: PDFDocumentProxy | null = null;
  let io: IntersectionObserver | null = null;

  onMount(() => {
    let dead = false;
    let destroy: (() => void) | null = null;
    (async () => {
      // pdf.js loads only when a PDF opens. The worker comes from the app bundle.
      const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({ data: data.slice(), useSystemFonts: true, enableXfa: false });
      destroy = () => void task.destroy();
      const d = await task.promise;
      if (dead) return;
      doc = d;
      const list: { w: number; h: number }[] = [];
      for (let i = 1; i <= d.numPages; i++) {
        const vp = (await d.getPage(i)).getViewport({ scale: 1 });
        list.push({ w: vp.width, h: vp.height });
      }
      if (dead) return;
      sizes = list;
      loading = false;
      await tick();
      fit();
      io = new IntersectionObserver((entries) => {
        for (const en of entries) {
          const i = Number((en.target as HTMLElement).dataset.page);
          if (en.isIntersecting) { visible.add(i); void draw(i); } else visible.delete(i);
        }
      }, { root: scroller, rootMargin: "400px 0px" });
      slots.forEach((s) => s && io?.observe(s));
    })().catch((e) => { if (!dead) { error = errText(e); loading = false; } });
    return () => {
      dead = true;
      io?.disconnect();
      for (const t of tasks.values()) t.cancel();
      destroy?.();
      doc = null;
    };
  });

  async function draw(i: number) {
    const d = doc;
    const c = canvases[i];
    if (!d || !c || drawn.get(i) === scale) return;
    const s = scale;
    drawn.set(i, s);
    tasks.get(i)?.cancel();
    try {
      const page = await d.getPage(i + 1);
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: s * dpr });
      const off = document.createElement("canvas");
      off.width = Math.floor(vp.width);
      off.height = Math.floor(vp.height);
      const t = page.render({ canvas: off, viewport: vp });
      tasks.set(i, t);
      await t.promise;
      if (drawn.get(i) !== s || doc !== d) return;
      // Swap in the new bitmap at once, so a zoom does not flash white.
      c.width = off.width;
      c.height = off.height;
      c.getContext("2d")?.drawImage(off, 0, 0);
    } catch (e) {
      if ((e as { name?: string })?.name !== "RenderingCancelledException") drawn.delete(i);
    } finally {
      tasks.delete(i);
    }
  }

  $effect(() => {
    void scale;
    for (const i of visible) void draw(i);
  });

  function setScale(next: number, keepFit = false) {
    const top = scroller ? scroller.scrollTop / Math.max(1, scroller.scrollHeight) : 0;
    scale = Math.min(MAX, Math.max(MIN, next));
    fitMode = keepFit;
    void tick().then(() => { if (scroller) scroller.scrollTop = top * scroller.scrollHeight; });
  }

  function fit() {
    if (!scroller || sizes.length === 0) return;
    const widest = Math.max(...sizes.map((p) => p.w));
    setScale(Math.min(1.3, (scroller.clientWidth - 64) / widest), true);
  }

  /** Zoom commands from the toolbar and the keyboard. */
  export function zoom(cmd: "in" | "out" | "reset") {
    if (cmd === "reset") fit();
    else setScale(cmd === "in" ? scale * 1.2 : scale / 1.2);
  }

  function goto(n: number) {
    const p = Math.min(sizes.length, Math.max(1, Math.round(n)));
    slots[p - 1]?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    current = p;
    pageInput = String(p);
  }

  function onscroll() {
    const mid = scroller.scrollTop + scroller.clientHeight / 3;
    let p = 1;
    for (let i = 0; i < slots.length; i++) if (slots[i] && slots[i].offsetTop <= mid) p = i + 1;
    if (p !== current) { current = p; pageInput = String(p); }
  }

  function onwheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setScale(scale * Math.exp(-e.deltaY * 0.01));
  }

  $effect(() => {
    if (!scroller) return;
    const ro = new ResizeObserver(() => { if (fitMode) fit(); });
    ro.observe(scroller);
    return () => ro.disconnect();
  });
</script>

<div class="scroller" bind:this={scroller} {onscroll} {onwheel} aria-label={t("dialog.viewer.pdfPages", { name })} role="document">
  {#if loading}
    <p class="note muted" role="status">{t("dialog.viewer.pdfOpening")}</p>
  {:else if error}
    <p class="note muted" role="alert">{t("dialog.viewer.pdfFailed", { error })}</p>
  {/if}
  {#each sizes as p, i (i)}
    <div class="page" data-page={i} bind:this={slots[i]} style:width="{p.w * scale}px" style:height="{p.h * scale}px">
      <canvas bind:this={canvases[i]} aria-label={t("dialog.viewer.pageN", { n: i + 1 })}></canvas>
    </div>
  {/each}
</div>
{#if sizes.length > 0}
  <div class="glass tools" role="toolbar" aria-label={t("dialog.viewer.pdfToolbar")}>
    <button class="icon-btn sm" onclick={() => goto(current - 1)} disabled={current <= 1} aria-label={t("dialog.viewer.prevPage")} title={t("dialog.viewer.prevPage")}><span class="flip"><Icon name="chevron" size={14} /></span></button>
    <label class="pg">
      <span class="sr-only">{t("dialog.viewer.page")}</span>
      <input inputmode="numeric" bind:value={pageInput} onchange={() => goto(Number(pageInput) || current)} onfocus={(e) => e.currentTarget.select()} />
      <span class="of">{t("dialog.viewer.pageOf", { n: sizes.length })}</span>
    </label>
    <button class="icon-btn sm" onclick={() => goto(current + 1)} disabled={current >= sizes.length} aria-label={t("dialog.viewer.nextPage")} title={t("dialog.viewer.nextPage")}><Icon name="chevron" size={14} /></button>
    <span class="sep" aria-hidden="true"></span>
    <button class="icon-btn sm" onclick={() => zoom("out")} disabled={scale <= MIN} aria-label={t("dialog.viewer.zoomOut")} title={t("dialog.viewer.zoomOut")}><span class="glyph">&minus;</span></button>
    <button class="pct" onclick={fit} title={t("dialog.viewer.fitWidth")} aria-pressed={fitMode}>{Math.round(scale * 100)}%</button>
    <button class="icon-btn sm" onclick={() => zoom("in")} disabled={scale >= MAX} aria-label={t("dialog.viewer.zoomIn")} title={t("dialog.viewer.zoomIn")}><Icon name="plus" size={14} /></button>
  </div>
{/if}

<style>
  .scroller { position: absolute; inset: 0; overflow: auto; padding: var(--s6) var(--s6) 88px; display: flex; flex-direction: column; align-items: center; gap: var(--s4); }
  .page { flex: none; background: #fff; border-radius: 3px; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12), 0 8px 24px rgba(40, 24, 12, 0.12); overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; }
  .note { margin: auto; }
  .tools { position: absolute; left: 50%; bottom: var(--s4); transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--glass-border); border-radius: 999px; }
  .tools .icon-btn { border-radius: 999px; }
  .flip { display: grid; transform: rotate(180deg); }
  .glyph { font-size: 18px; line-height: 1; }
  .pg { display: flex; align-items: center; gap: var(--s1); padding: 0 var(--s2); font-size: 12px; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  .pg input { width: 36px; height: 24px; padding: 0 4px; text-align: center; border-radius: 999px; font-size: 12px; background: var(--bg-elev); border-color: var(--border); }
  .of { white-space: nowrap; }
  .sep { width: 1px; height: 18px; margin: 0 var(--s1); background: var(--border-strong); }
  .pct { min-width: 52px; height: 28px; padding: 0 var(--s2); border-radius: 999px; font-size: 12px; font-variant-numeric: tabular-nums; text-align: center; color: var(--fg); }
  .pct:hover { background: var(--bg-hover); }
  .pct[aria-pressed="true"] { color: var(--accent); }
</style>
