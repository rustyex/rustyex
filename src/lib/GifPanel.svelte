<script lang="ts">
  // The GIF tab of the picker. It shows trending GIFs or search results of one provider.
  import { app } from "./state.svelte";
  import { t as tr } from "./i18n.svelte";
  import { isTauri } from "./api";
  import { openSettings } from "./settingsTabs.svelte";
  import { openExternal, errText } from "./util";
  import { giphyProvider, mockGifProvider, type GifItem, type GifProvider } from "./emoji/gif";

  let { query, onpick, onclose }: { query: string; onpick: (g: GifItem) => void; onclose: () => void } = $props();

  const key = $derived(((app.settings as { giphyApiKey?: string | null }).giphyApiKey ?? "").trim());
  // The mock runs outside Tauri. It makes no network request.
  const provider: GifProvider | null = $derived(isTauri ? (key ? giphyProvider(key) : null) : mockGifProvider());

  let items = $state<GifItem[]>([]);
  let next = $state<number | null>(null);
  let loading = $state(false);
  let error = $state("");
  let seq = 0;
  let abort: AbortController | null = null;

  async function load(p: GifProvider, q: string, offset: number) {
    abort?.abort();
    abort = new AbortController();
    const mine = ++seq;
    loading = true;
    error = "";
    try {
      const page = q ? await p.search(q, { offset, signal: abort.signal }) : await p.trending({ offset, signal: abort.signal });
      if (mine !== seq) return;
      items = offset === 0 ? page.items : [...items, ...page.items];
      next = page.next;
    } catch (e) {
      if (mine !== seq || (e as { name?: string })?.name === "AbortError") return;
      error = errText(e);
      if (offset === 0) { items = []; next = null; }
    } finally {
      if (mine === seq) loading = false;
    }
  }

  // Wait for a short pause in typing. Nothing loads without a provider.
  $effect(() => {
    const p = provider;
    const q = query.trim();
    if (!p) return;
    const t = setTimeout(() => void load(p, q, 0), q ? 350 : 0);
    return () => { clearTimeout(t); abort?.abort(); seq++; loading = false; };
  });

  function more(e: Event) {
    const el = e.currentTarget as HTMLElement;
    if (provider && next !== null && !loading && el.scrollTop + el.clientHeight > el.scrollHeight - 120) void load(provider, query.trim(), next);
  }

  const keyParts = $derived(tr("media.gif.needKey", { link: "\x01" }).split("\x01"));
  const cols = $derived([items.filter((_, i) => i % 2 === 0), items.filter((_, i) => i % 2 === 1)]);
</script>

{#if !provider}
  <div class="note">
    <p>{keyParts[0]}<a href="https://developers.giphy.com/" onclick={(e) => { e.preventDefault(); void openExternal("https://developers.giphy.com/"); }}>developers.giphy.com</a>{keyParts[1] ?? ""}</p>
    <button type="button" class="btn small" onclick={() => { onclose(); openSettings(app, "messaging"); }}>{tr("media.gif.openSettings")}</button>
  </div>
{:else}
  <div class="scroll" onscroll={more}>
    {#if error}
      <p class="msg" role="alert">{error}</p>
    {:else if !loading && items.length === 0}
      <p class="msg">{tr("media.gif.none")}</p>
    {/if}
    <div class="cols">
      {#each cols as col, c (c)}
        <div class="col">
          {#each col as g (g.id)}
            <button type="button" class="gif" title={g.title} aria-label={g.title || "GIF"} onclick={() => onpick(g)}>
              <img src={g.preview.url} alt="" loading="lazy" width={g.preview.width || undefined} height={g.preview.height || undefined} />
            </button>
          {/each}
        </div>
      {/each}
    </div>
    {#if loading}<p class="msg">{tr("media.loading")}</p>{/if}
  </div>
  <div class="foot">
    {#if provider.remote}
      <span>{tr("media.gif.remote")}</span>
      <strong>Powered by GIPHY</strong>
    {:else}
      <span>{tr("media.gif.demo")}</span>
    {/if}
  </div>
{/if}

<style>
  .note { flex: 1; padding: var(--s4); display: flex; flex-direction: column; gap: var(--s3); align-items: flex-start; color: var(--fg-muted); }
  .note p { margin: 0; }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s2); }
  .cols { display: flex; gap: var(--s2); align-items: flex-start; }
  .col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--s2); }
  .gif { display: block; padding: 0; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-hover); line-height: 0; }
  .gif:hover, .gif:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .gif img { width: 100%; height: auto; display: block; }
  .msg { margin: var(--s3); text-align: center; color: var(--fg-muted); font-size: 12px; }
  .foot { display: flex; justify-content: space-between; gap: var(--s2); padding: var(--s1) var(--s3); border-top: 1px solid var(--border); font-size: 12px; color: var(--fg-muted); }
  .foot strong { font-weight: 600; white-space: nowrap; }
</style>
