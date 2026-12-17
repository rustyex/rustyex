<script lang="ts">
  import type { FileInfo } from "./types";
  import { app, downloadFile } from "./state.svelte";
  import { getFileInfo, getPreview, isImageInfo } from "./files";
  import { errText, fileLabel, formatBytes } from "./util";
  import Icon from "./Icon.svelte";

  let { url, tile = false }: { url: string; tile?: boolean } = $props();

  let info = $state<FileInfo | null>(null);
  let preview = $state<string | null>(null);

  // Webex scans each file for viruses. It answers "still scanning" until it is done.
  let scanning = $state(false);
  const SCAN_TRIES = 8;
  const SCAN_WAIT_MS = 2500;

  $effect(() => {
    const u = url;
    info = null;
    preview = null;
    scanning = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const live = () => !gone && u === url;

    async function loadPreview(attempt: number) {
      try {
        const p = await getPreview(u);
        if (live()) { preview = p; scanning = false; }
      } catch (e) {
        if (!live()) return;
        if (/still scanning/i.test(errText(e)) && attempt < SCAN_TRIES) {
          scanning = true;
          timer = setTimeout(() => void loadPreview(attempt + 1), SCAN_WAIT_MS);
        } else {
          scanning = false;
        }
      }
    }

    getFileInfo(u).then((i) => {
      if (!live()) return;
      info = i;
      if (isImageInfo(i)) void loadPreview(0);
    });
    return () => { gone = true; clearTimeout(timer); };
  });

  const name = $derived(info?.name ?? fileLabel(url, 0));
  const size = $derived(formatBytes(info?.size));
  const isImg = $derived(info ? isImageInfo(info) : false);
</script>

{#if preview}
  <figure class="img" class:tile>
    <button class="thumb" onclick={() => (app.lightbox = { src: preview!, name, url })} aria-label="Open image {name}">
      <img src={preview} alt={name} />
    </button>
    <figcaption>
      <span class="name" title={name}>{name}</span>
      {#if size}<span class="size">{size}</span>{/if}
      <button class="icon-btn sm" onclick={() => downloadFile(url, name)} aria-label="Download {name}" title="Download"><Icon name="download" size={14} /></button>
    </figcaption>
  </figure>
{:else if tile}
  <div class="card tile">
    <div class="ph"><Icon name={isImg ? "image" : "file"} size={28} /></div>
    <div class="bar">
      <span class="meta">
        <span class="name" title={name}>{info ? name : "Loading..."}</span>
        {#if scanning}<span class="size scan" role="status">Scanning for viruses</span>{:else if size}<span class="size">{size}</span>{/if}
      </span>
      <button class="icon-btn sm" onclick={() => downloadFile(url, name)} aria-label="Download {name}" title="Download"><Icon name="download" size={14} /></button>
    </div>
  </div>
{:else}
  <div class="card">
    <span class="ico"><Icon name={isImg ? "image" : "file"} size={18} /></span>
    <span class="meta">
      <span class="name" title={name}>{info ? name : "Loading..."}</span>
      {#if scanning}<span class="size scan" role="status">Scanning for viruses</span>{:else if size}<span class="size">{size}</span>{/if}
    </span>
    <button class="icon-btn sm" onclick={() => downloadFile(url, name)} aria-label="Download {name}" title="Download"><Icon name="download" size={14} /></button>
  </div>
{/if}

<style>
  .img { margin: var(--s1) 0 0; width: fit-content; max-width: min(360px, 100%); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; background: var(--bg-elev); }
  .img.tile { width: 100%; max-width: none; margin: 0; }
  .thumb { display: block; width: 100%; background: var(--bg-sunken); cursor: zoom-in; }
  .thumb img { display: block; max-width: 100%; max-height: 260px; margin: 0 auto; object-fit: contain; }
  .tile .thumb img { height: 140px; width: 100%; object-fit: cover; max-height: none; }
  figcaption { display: flex; align-items: center; gap: var(--s2); padding: var(--s1) var(--s1) var(--s1) var(--s3); border-top: 1px solid var(--border); }
  .card { display: flex; align-items: center; gap: var(--s3); margin-top: var(--s1); width: fit-content; max-width: min(360px, 100%); padding: var(--s2) var(--s2) var(--s2) var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); }
  .card.tile { flex-direction: column; align-items: stretch; gap: 0; width: 100%; max-width: none; margin: 0; padding: 0; overflow: hidden; }
  .ph { height: 140px; display: grid; place-items: center; background: var(--bg-sunken); color: var(--fg-muted); }
  .bar { display: flex; align-items: center; gap: var(--s2); padding: var(--s1) var(--s1) var(--s1) var(--s3); border-top: 1px solid var(--border); }
  .ico { display: grid; place-items: center; width: 36px; height: 36px; border-radius: var(--radius-sm); background: var(--accent-soft); color: var(--accent); flex: none; }
  .meta { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.3; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; flex: 1; min-width: 0; }
  .meta .name { flex: none; }
  .size { color: var(--fg-muted); font-size: 12px; }
  .size.scan { color: var(--warn); animation: scanpulse 1.6s ease-in-out infinite; }
  @keyframes scanpulse { 50% { opacity: 0.5; } }
  @media (prefers-reduced-motion: reduce) { .size.scan { animation: none; } }
</style>
