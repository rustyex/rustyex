<script lang="ts">
  import { slidePill } from "./pill";
  import { onDestroy } from "svelte";
  import { api } from "./api";
  import { app, notify, openViewer } from "./state.svelte";
  import type { FileHit, RoomView } from "./types";
  import { errText, fileLabel, formatBytes, formatDay } from "./util";
  import Icon from "./Icon.svelte";
  import { t as tr, type MessageKey } from "./i18n.svelte";

  let { room }: { room: RoomView } = $props();

  type Kind = "all" | "image" | "doc" | "other";
  type State = "loading" | "ok" | "scanning" | "blocked";
  interface Meta { name: string; size: number | null; mime: string | null; preview: string | null; state: State; tries: number }

  const RETRY_MS = 8000;
  const MAX_TRIES = 6;
  const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;
  const DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|odt|ods|odp|key|pages|numbers)$/i;

  let hits = $state<FileHit[]>([]);
  let loading = $state(true);
  let meta = $state<Record<string, Meta>>({});
  let view = $state<"grid" | "list">("grid");
  let kind = $state<Kind>("all");
  let filter = $state("");
  let gen = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const started = new Set<string>();

  const nameOf = (h: FileHit) => meta[h.url]?.name || h.name || fileLabel(h.url, 0);
  const mimeOf = (h: FileHit) => meta[h.url]?.mime ?? h.mimeType;
  const sizeOf = (h: FileHit) => meta[h.url]?.size ?? h.size;

  function kindOf(h: FileHit): Exclude<Kind, "all"> {
    const mime = mimeOf(h);
    const name = nameOf(h);
    if (mime ? mime.startsWith("image/") : IMAGE_EXT.test(name)) return "image";
    if (mime ? /pdf|word|excel|sheet|presentation|powerpoint|text\//.test(mime) : DOC_EXT.test(name)) return "doc";
    return "other";
  }

  const shown = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    return hits.filter((h) => (kind === "all" || kindOf(h) === kind) && (!q || nameOf(h).toLowerCase().includes(q)));
  });

  function setMeta(url: string, patch: Partial<Meta>) {
    const cur = meta[url] ?? { name: "", size: null, mime: null, preview: null, state: "loading" as State, tries: 0 };
    meta[url] = { ...cur, ...patch };
  }

  /** Reads the failure of a file request. Webex answers 423 while it scans, and policy can block a file. */
  function failState(e: unknown): State | null {
    const text = errText(e);
    if (/still scanning/i.test(text)) return "scanning";
    if (/blocked by your organization/i.test(text)) return "blocked";
    return null;
  }

  async function load(h: FileHit, g: number) {
    if (g !== gen) return;
    const url = h.url;
    const tries = (meta[url]?.tries ?? 0) + 1;
    setMeta(url, { state: meta[url]?.state === "scanning" ? "scanning" : "loading", tries });
    try {
      let mime = h.mimeType;
      if (!h.name || !h.mimeType) {
        const info = await api.fileInfo(url);
        if (g !== gen) return;
        mime = info.mimeType;
        setMeta(url, { name: info.name, size: info.size ?? h.size, mime });
      }
      const isImage = mime ? mime.startsWith("image/") : IMAGE_EXT.test(nameOf(h));
      if (isImage) {
        try {
          const preview = await api.filePreview(url);
          if (g !== gen) return;
          setMeta(url, { preview });
        } catch (e) {
          const s = failState(e);
          if (s) throw e;
        }
      }
      setMeta(url, { state: "ok" });
    } catch (e) {
      if (g !== gen) return;
      const s = failState(e);
      if (s === "scanning" && tries < MAX_TRIES) {
        setMeta(url, { state: "scanning" });
        const t = setTimeout(() => { timers.delete(t); load(h, g); }, RETRY_MS);
        timers.add(t);
      } else {
        setMeta(url, { state: s ?? "ok" });
      }
    }
  }

  /** Starts the lookup when the tile scrolls into view. */
  function visible(node: HTMLElement, h: FileHit) {
    const g = gen;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      io.disconnect();
      if (started.has(h.url)) return;
      started.add(h.url);
      load(h, g);
    }, { rootMargin: "200px" });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  async function download(h: FileHit) {
    try {
      const path = await api.downloadFile(h.url);
      notify(tr("space.files.saved", { path }));
    } catch (e) {
      const s = failState(e);
      if (s === "blocked") setMeta(h.url, { state: "blocked" });
      notify(s === "scanning" ? tr("space.files.scanningNotify", { name: nameOf(h) }) : errText(e));
    }
  }

  /** Opens the viewer on a file. The arrow keys move through the files that the filter shows. */
  function open(h: FileHit) {
    const list = shown.filter((x) => meta[x.url]?.state !== "blocked");
    const items = list.map((x) => ({
      url: x.url,
      name: nameOf(x),
      size: sizeOf(x),
      mimeType: mimeOf(x),
      time: x.created || null,
      sender: app.messages[x.roomId]?.find((m) => m.id === x.messageId)?.authorName ?? null,
    }));
    openViewer(items, Math.max(0, list.indexOf(h)));
  }

  $effect(() => {
    const id = room.id;
    gen++;
    for (const t of timers) clearTimeout(t);
    timers.clear();
    started.clear();
    loading = true;
    hits = [];
    meta = {};
    api.roomFiles(id)
      .then((list) => { if (room.id === id) hits = list; })
      .catch((e) => notify(tr("space.files.loadFail", { error: errText(e) })))
      .finally(() => { if (room.id === id) loading = false; });
  });

  onDestroy(() => { gen++; for (const t of timers) clearTimeout(t); });

  const kinds: { id: Kind; label: MessageKey }[] = [
    { id: "all", label: "space.files.kind.all" },
    { id: "image", label: "space.files.kind.image" },
    { id: "doc", label: "space.files.kind.doc" },
    { id: "other", label: "space.files.kind.rest" },
  ];
</script>

<div class="files">
  <div class="bar">
    <div class="search">
      <Icon name="search" size={14} />
      <input type="search" placeholder={tr("space.files.filterPh")} aria-label={tr("space.files.filterLabel")} bind:value={filter} />
    </div>
    <div class="seg" role="group" aria-label={tr("space.files.typeLabel")} use:slidePill>
      {#each kinds as k (k.id)}
        <button class:on={kind === k.id} aria-pressed={kind === k.id} onclick={() => (kind = k.id)}>{tr(k.label)}</button>
      {/each}
    </div>
    <div class="seg views" role="group" aria-label={tr("space.files.viewLabel")} use:slidePill>
      <button class:on={view === "grid"} aria-pressed={view === "grid"} aria-label={tr("space.files.gridView")} title={tr("space.files.grid")} onclick={() => (view = "grid")}><Icon name="image" size={14} /></button>
      <button class:on={view === "list"} aria-pressed={view === "list"} aria-label={tr("space.files.listView")} title={tr("space.files.list")} onclick={() => (view = "list")}><Icon name="list" size={14} /></button>
    </div>
  </div>

  {#if loading}
    <p class="muted empty">{tr("common.loading")}</p>
  {:else if hits.length === 0}
    <p class="muted empty">{tr("space.files.none")}</p>
  {:else if shown.length === 0}
    <p class="muted empty">{tr("space.files.noMatch")}</p>
  {:else}
    <ul class={view}>
      {#each shown as h (h.messageId + h.url)}
        {@const m = meta[h.url]}
        <li use:visible={h}>
          <button class="open" onclick={() => open(h)} disabled={m?.state === "blocked"} aria-label={tr("space.files.open", { name: nameOf(h) })}>
            <span class="thumb">
              {#if m?.preview}
                <img src={m.preview} alt={nameOf(h)} />
              {:else}
                <Icon name={kindOf(h) === "image" ? "image" : "file"} size={view === "grid" ? 28 : 18} />
              {/if}
              {#if m?.state === "scanning"}
                <span class="badge scan" role="status">{tr("space.files.scanning")}</span>
              {:else if m?.state === "blocked"}
                <span class="badge block"><Icon name="lock" size={11} /> {tr("space.files.blocked")}</span>
              {/if}
            </span>
          </button>
          <span class="meta">
            <span class="name" title={nameOf(h)}>{nameOf(h)}</span>
            <span class="by muted">{[formatBytes(sizeOf(h)), h.created ? formatDay(h.created) : ""].filter(Boolean).join(", ")}</span>
            {#if view === "list" && m?.state === "scanning"}<span class="by state">{tr("space.files.scanning")}</span>{/if}
            {#if view === "list" && m?.state === "blocked"}<span class="by state">{tr("space.files.blocked")}</span>{/if}
          </span>
          <button class="icon-btn sm dl" onclick={() => download(h)} disabled={m?.state === "blocked"} aria-label={tr("space.files.downloadName", { name: nameOf(h) })} title={tr("space.files.download")}><Icon name="download" size={14} /></button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .files { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s4) var(--pad) var(--s6); }
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); margin-bottom: var(--s4); }
  .search { display: flex; align-items: center; gap: var(--s2); flex: 1; min-width: 160px; padding: 0 var(--s3); height: 32px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); color: var(--fg-muted); }
  .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--fg); font: inherit; }
  .seg { display: flex; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; background: var(--bg-elev); }
  .seg button { height: 30px; padding: 0 var(--s3); font-size: 13px; color: var(--fg-muted); }
  .seg button.on { color: var(--accent); font-weight: 500; }
  .seg :global(.pill-ind) { background: var(--accent-soft); }
  .views button { padding: 0 var(--s2); display: grid; place-items: center; }
  .empty { text-align: center; margin-top: var(--s8); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { position: relative; min-width: 0; }
  .open { display: block; width: 100%; padding: 0; text-align: inherit; }
  .open:disabled { cursor: default; }
  .thumb { position: relative; display: grid; place-items: center; background: var(--bg-sunken); color: var(--fg-muted); overflow: hidden; }
  .thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .meta { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .by { font-size: 12px; }
  .state { color: var(--accent); }
  .badge { position: absolute; left: var(--s2); bottom: var(--s2); display: inline-flex; align-items: center; gap: 4px; padding: 2px var(--s2); border-radius: 999px; font-size: 11px; font-weight: 500; background: var(--bg-elev); border: 1px solid var(--border); color: var(--fg-muted); }
  .badge.scan { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.5; } }
  @media (prefers-reduced-motion: reduce) { .badge.scan { animation: none; } }

  ul.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--s4); }
  .grid li { display: flex; flex-direction: column; gap: var(--s1); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); overflow: hidden; }
  .grid .thumb { height: 140px; }
  .grid .meta { padding: 0 var(--s10, 40px) var(--s2) var(--s3); }
  .grid .dl { position: absolute; right: var(--s1); bottom: var(--s1); }

  ul.list { display: flex; flex-direction: column; }
  .list li { display: flex; align-items: center; gap: var(--s3); padding: var(--s1) var(--s2); border-bottom: 1px solid var(--border); }
  .list .open { width: 40px; flex: none; }
  .list .thumb { width: 40px; height: 40px; border-radius: var(--radius-sm); }
  .list .meta { flex: 1; }
  .list .thumb .badge { display: none; }
</style>
