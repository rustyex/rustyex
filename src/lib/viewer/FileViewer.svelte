<script lang="ts">
  import { fade, scale as scaleT } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import { api, isTauri } from "../api";
  import { app, downloadFile, notify } from "../state.svelte";
  import { getFileInfo } from "../files";
  import { errText, fileLabel, formatBytes, formatWhen } from "../util";
  import Icon from "../Icon.svelte";
  import type { IconName } from "../Icon.svelte";
  import ImageView from "./ImageView.svelte";
  import PdfView from "./PdfView.svelte";
  import { TEXT_MAX, blobType, extOf, prettyText, previewKind, stepIndex, type PreviewKind } from "./kind";
  import { isMac } from "../platform";
  import { t } from "../i18n.svelte";

  type Load =
    | { status: "loading" }
    | { status: "ready"; kind: PreviewKind; src?: string; bytes?: Uint8Array; text?: string }
    | { status: "error"; reason: "scanning" | "blocked" | "large" | "failed"; message: string };

  interface Shown { url: string; name: string; size: number | null; mime: string | null; sender: string | null; time: string | null; kind: PreviewKind }

  let shown = $state<Shown | null>(null);
  let load = $state<Load>({ status: "loading" });
  let retry = $state(0);
  let panel = $state<HTMLDivElement>();
  let zoomer = $state<{ zoom: (c: "in" | "out" | "reset") => void }>();
  let pressedOutside = false;

  // Read at each transition, so a change of the system setting applies at once.
  const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Reduced motion swaps the scale for a short cross fade.
  function panelIn(node: Element) { return reduced() ? fade(node, { duration: 120 }) : scaleT(node, { start: 0.96, duration: 220, easing: cubicOut }); }
  function panelOut(node: Element) { return reduced() ? fade(node, { duration: 100 }) : scaleT(node, { start: 0.98, duration: 120 }); }
  const v = $derived(app.viewer);
  const count = $derived(v?.items.length ?? 0);

  function close() { app.viewer = null; }
  function step(delta: number) {
    if (!app.viewer || count < 2) return;
    app.viewer.index = stepIndex(app.viewer.index, delta, count);
  }

  function failReason(text: string): "scanning" | "blocked" | "large" | "failed" {
    if (/still scanning/i.test(text)) return "scanning";
    if (/blocked by your organization/i.test(text)) return "blocked";
    if (/too large/i.test(text)) return "large";
    return "failed";
  }

  // Loads the current file. A newer file or a close stops an older load.
  $effect(() => {
    const cur = app.viewer;
    void retry;
    if (!cur) { shown = null; return; }
    const item = cur.items[cur.index];
    if (!item) return;
    let gone = false;
    let blob: string | null = null;
    const first: Shown = {
      url: item.url, name: item.name || fileLabel(item.url, 0), size: item.size ?? null, mime: item.mimeType ?? null,
      sender: item.sender ?? null, time: item.time ?? null, kind: previewKind(item.name ?? "", item.mimeType),
    };
    shown = first;
    load = { status: "loading" };
    (async () => {
      const info = await getFileInfo(item.url);
      if (gone) return;
      const name = item.name || info.name || first.name;
      const mime = item.mimeType ?? info.mimeType;
      const size = item.size ?? info.size;
      const kind = previewKind(name, mime);
      shown = { ...first, name, mime, size, kind };
      if (kind === "other") { load = { status: "ready", kind }; return; }
      if (kind === "text" && size !== null && size > TEXT_MAX) {
        load = { status: "error", reason: "large", message: t("dialog.viewer.textTooLarge") };
        return;
      }
      try {
        const buf = await api.fileRead(item.url, kind === "text" ? TEXT_MAX : undefined);
        if (gone) return;
        if (kind === "text") {
          load = { status: "ready", kind, text: prettyText(new TextDecoder().decode(buf), name) };
        } else if (kind === "pdf") {
          load = { status: "ready", kind, bytes: new Uint8Array(buf) };
        } else {
          blob = URL.createObjectURL(new Blob([buf], { type: blobType(name, mime) }));
          load = { status: "ready", kind, src: blob };
        }
      } catch (e) {
        if (gone) return;
        const message = errText(e);
        load = { status: "error", reason: failReason(message), message };
      }
    })();
    return () => { gone = true; if (blob) URL.revokeObjectURL(blob); };
  });

  // Moves the focus into the viewer and back to the file card on close.
  $effect(() => {
    if (!panel) return;
    const back = document.activeElement as HTMLElement | null;
    panel.focus();
    return () => { if (back?.isConnected) back.focus(); };
  });

  function isField(t: EventTarget | null) {
    const el = t as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "VIDEO" || el.tagName === "AUDIO" || el.isContentEditable);
  }

  function onkeydown(e: KeyboardEvent) {
    if (!app.viewer) return;
    if (e.key === "Tab" && panel) { trap(e); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || isField(e.target)) return;
    if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
    else if (e.key === "+" || e.key === "=") { zoomer?.zoom("in"); e.preventDefault(); }
    else if (e.key === "-") { zoomer?.zoom("out"); e.preventDefault(); }
    else if (e.key === "0") { zoomer?.zoom("reset"); e.preventDefault(); }
  }

  /** Keeps Tab inside the viewer. */
  function trap(e: KeyboardEvent) {
    const list = [...panel!.querySelectorAll<HTMLElement>("button:not(:disabled), input, video, audio, [tabindex]:not([tabindex='-1'])")].filter((el) => el.offsetParent !== null);
    if (list.length === 0) return;
    const first = list[0];
    const last = list[list.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === panel)) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && (at === last || !panel!.contains(at))) { first.focus(); e.preventDefault(); }
  }

  async function openInApp() {
    if (!shown) return;
    try { await api.fileOpen(shown.url); } catch (e) { notify(t("dialog.viewer.openFailed", { error: errText(e) })); }
  }
  async function quickLook() {
    if (!shown) return;
    try { await api.fileQuickLook(shown.url); } catch (e) { notify(t("dialog.viewer.quickLookFailed", { error: errText(e) })); }
  }
  async function copy() {
    if (!shown) return;
    try {
      if (load.status === "ready" && load.text !== undefined) {
        await navigator.clipboard.writeText(load.text);
        notify(t("dialog.viewer.copiedText"));
      } else {
        await api.fileCopy(shown.url);
        notify(isTauri ? t("dialog.viewer.copiedFile") : t("dialog.viewer.demoCopy"));
      }
    } catch (e) {
      notify(t("dialog.viewer.copyFailed", { error: errText(e) }));
    }
  }

  const ICONS: Record<PreviewKind, IconName> = { pdf: "file", image: "image", video: "video", audio: "mic", text: "code", other: "file" };
  const meta = $derived(shown ? [formatBytes(shown.size), shown.sender, shown.time ? formatWhen(shown.time) : ""].filter(Boolean) : []);
</script>

<svelte:window {onkeydown} />

{#if v && shown}
  <div
    class="backdrop"
    transition:fade={{ duration: reduced() ? 120 : 160 }}
    onpointerdown={(e) => (pressedOutside = e.target === e.currentTarget)}
    onclick={(e) => { if (pressedOutside && e.target === e.currentTarget) close(); pressedOutside = false; }}
    role="presentation"
  >
    <div
      class="glass panel"
      bind:this={panel}
      role="dialog"
      aria-modal="true"
      aria-label={t("dialog.viewer.preview", { name: shown.name })}
      tabindex="-1"
      in:panelIn
      out:panelOut
    >
      <header>
        <span class="badge" aria-hidden="true"><Icon name={ICONS[shown.kind]} size={18} /><span class="ext">{extOf(shown.name).slice(0, 4)}</span></span>
        <div class="title">
          <h2 title={shown.name}>{shown.name}</h2>
          <p class="muted">
            {#each meta as part, i (i)}{#if i > 0}<span class="dot" aria-hidden="true">&middot;</span>{/if}<span>{part}</span>{/each}
            {#if count > 1}<span class="dot" aria-hidden="true">&middot;</span><span class="counter">{t("dialog.viewer.fileOf", { n: v.index + 1, total: count })}</span>{/if}
          </p>
        </div>
        <div class="actions">
          <button class="icon-btn" onclick={() => shown && downloadFile(shown.url, shown.name)} aria-label={t("dialog.viewer.download")} title={t("dialog.viewer.download")}><Icon name="download" /></button>
          <button class="icon-btn" onclick={openInApp} aria-label={t("dialog.viewer.openApp")} title={t("dialog.viewer.openApp")}><Icon name="external" /></button>
          <!-- Quick Look and copying a file need macOS. Copying text works everywhere. -->
          {#if isMac}<button class="icon-btn" onclick={quickLook} aria-label={t("dialog.viewer.quickLook")} title={t("dialog.viewer.quickLook")}><Icon name="eye" /></button>{/if}
          {#if isMac || (load.status === "ready" && load.text !== undefined)}<button class="icon-btn" onclick={copy} aria-label={t("dialog.viewer.copy")} title={t("dialog.viewer.copy")}><Icon name="copy" /></button>{/if}
          <span class="sep" aria-hidden="true"></span>
          <button class="icon-btn" onclick={close} aria-label={t("common.close")} title={t("common.close")}><Icon name="close" /></button>
        </div>
      </header>

      <div class="body" class:dark={load.status === "ready" && (load.kind === "video")}>
        {#if load.status === "loading"}
          <div class="center" role="status"><span class="spinner" aria-hidden="true"></span><span class="muted">{t("dialog.viewer.loading")}</span></div>
        {:else if load.status === "error"}
          <div class="center">
            <span class="big" aria-hidden="true"><Icon name={load.reason === "blocked" ? "lock" : ICONS[shown.kind]} size={44} /></span>
            {#if load.reason === "scanning"}
              <p>{t("dialog.viewer.scanning")}</p>
              <button class="btn" onclick={() => retry++}>{t("dialog.viewer.retry")}</button>
            {:else if load.reason === "blocked"}
              <p>{t("dialog.viewer.blocked")}</p>
            {:else if load.reason === "large"}
              <p>{t("dialog.viewer.tooLarge")}</p>
              <div class="row"><button class="btn primary" onclick={openInApp}><Icon name="external" size={14} /> {t("dialog.viewer.openApp")}</button>{#if isMac}<button class="btn" onclick={quickLook}><Icon name="eye" size={14} /> {t("dialog.viewer.quickLook")}</button>{/if}</div>
            {:else}
              <p>{t("dialog.viewer.loadFailed")}</p>
              <p class="muted small">{load.message}</p>
              <div class="row"><button class="btn" onclick={() => retry++}>{t("dialog.viewer.retry")}</button><button class="btn" onclick={openInApp}><Icon name="external" size={14} /> {t("dialog.viewer.openApp")}</button></div>
            {/if}
          </div>
        {:else if load.kind === "pdf" && load.bytes}
          {#key load.bytes}<PdfView data={load.bytes} name={shown.name} bind:this={zoomer} />{/key}
        {:else if load.kind === "image" && load.src}
          <ImageView src={load.src} name={shown.name} bind:this={zoomer} />
        {:else if load.kind === "video" && load.src}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video class="media" src={load.src} controls autoplay={!reduced()} playsinline></video>
        {:else if load.kind === "audio" && load.src}
          <div class="center"><span class="big" aria-hidden="true"><Icon name="mic" size={44} /></span><audio src={load.src} controls></audio></div>
        {:else if load.kind === "text" && load.text !== undefined}
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <pre class="text" tabindex="0" aria-label={t("dialog.viewer.textOf", { name: shown.name })}>{load.text}</pre>
        {:else}
          <div class="center">
            <span class="big tile" aria-hidden="true"><Icon name="file" size={52} /><span class="ext">{extOf(shown.name) || t("dialog.viewer.extFile")}</span></span>
            <p>{t("dialog.viewer.noPreview")}</p>
            <div class="row">
              <button class="btn primary" onclick={openInApp}><Icon name="external" size={14} /> {t("dialog.viewer.openApp")}</button>
              {#if isMac}<button class="btn" onclick={quickLook}><Icon name="eye" size={14} /> {t("dialog.viewer.quickLook")}</button>{/if}
            </div>
          </div>
        {/if}

        {#if count > 1}
          <button class="nav prev glass" onclick={() => step(-1)} aria-label={t("dialog.viewer.prev")} title={t("dialog.viewer.prev")}><span class="flip"><Icon name="chevron" size={18} /></span></button>
          <button class="nav next glass" onclick={() => step(1)} aria-label={t("dialog.viewer.next")} title={t("dialog.viewer.next")}><Icon name="chevron" size={18} /></button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .backdrop { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: var(--s6); background: var(--overlay); -webkit-backdrop-filter: blur(10px) saturate(120%); backdrop-filter: blur(10px) saturate(120%); }
  .panel { display: flex; flex-direction: column; width: min(1120px, 100%); height: min(880px, 100%); border: 1px solid var(--glass-border); border-radius: 16px; overflow: hidden; outline: none; box-shadow: var(--glass-edge), 0 30px 80px light-dark(rgba(60, 32, 12, 0.28), rgba(0, 0, 0, 0.6)), 0 4px 14px light-dark(rgba(60, 32, 12, 0.1), rgba(0, 0, 0, 0.4)) !important; }
  header { display: flex; align-items: center; gap: var(--s3); padding: var(--s3) var(--s3) var(--s3) var(--s4); border-bottom: 1px solid var(--glass-border); }
  .badge { position: relative; display: grid; place-items: center; width: 40px; height: 40px; flex: none; border-radius: 10px; background: var(--accent-soft); color: var(--accent); }
  .badge .ext { position: absolute; bottom: -4px; right: -6px; padding: 0 4px; border-radius: 4px; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; background: var(--accent-grad); color: var(--accent-fg); }
  .badge .ext:empty { display: none; }
  .title { flex: 1; min-width: 0; }
  h2 { margin: 0; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title p { margin: 0; font-size: 12px; display: flex; flex-wrap: wrap; gap: 0 6px; }
  .counter { color: var(--accent); font-weight: 500; }
  .actions { display: flex; align-items: center; gap: 2px; }
  .sep { width: 1px; height: 20px; margin: 0 var(--s1); background: var(--border-strong); }
  .body { position: relative; flex: 1; min-height: 0; background: color-mix(in srgb, var(--bg-sunken) 70%, transparent); }
  .body.dark { background: #0b0b0c; }
  .center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s3); padding: var(--s6); text-align: center; }
  .center p { margin: 0; }
  .small { font-size: 12px; max-width: 48ch; }
  .row { display: flex; gap: var(--s2); flex-wrap: wrap; justify-content: center; }
  .big { display: grid; place-items: center; width: 88px; height: 88px; border-radius: 22px; background: var(--accent-soft); color: var(--accent); }
  .big.tile { position: relative; width: 112px; height: 136px; border-radius: 16px; box-shadow: var(--shadow); }
  .big.tile .ext { position: absolute; bottom: 14px; padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; background: var(--accent-grad); color: var(--accent-fg); }
  .spinner { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid var(--border-strong); border-top-color: var(--accent); animation: spin 0.8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
  .media { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
  .center audio { width: min(420px, 100%); }
  .text { position: absolute; inset: 0; margin: 0; overflow: auto; padding: var(--s5) var(--s6); font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 4; color: var(--fg); background: var(--bg-elev); outline: none; }
  .nav { position: absolute; top: 50%; transform: translateY(-50%); z-index: 2; display: grid; place-items: center; width: 40px; height: 40px; border: 1px solid var(--glass-border); border-radius: 999px; color: var(--fg); opacity: 0.85; transition: opacity 0.12s, transform 0.12s; }
  .nav:hover { opacity: 1; transform: translateY(-50%) scale(1.06); }
  .nav.prev { left: var(--s3); }
  .nav.next { right: var(--s3); }
  .flip { display: grid; transform: rotate(180deg); }
</style>
