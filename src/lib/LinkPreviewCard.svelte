<script lang="ts">
  import { untrack } from "svelte";
  import { linkPreviews, previewOf, requestPreview } from "./state/linkPreviews.svelte";
  import { firstPreviewLink } from "./linkPreview";
  import { openInBrowser } from "./calls/entry";

  let { text }: { text: string } = $props();
  const url = $derived(linkPreviews.enabled ? firstPreviewLink(text) : null);
  const p = $derived(url ? previewOf(url) : null);
  $effect(() => {
    const u = url;
    if (u) untrack(() => requestPreview(u));
  });
</script>

{#if p && p !== "loading" && (p.title || p.description)}
  <button class="card" onclick={() => void openInBrowser(p.url)} title={p.url}>
    {#if p.image}<img src={p.image} alt="" loading="lazy" />{/if}
    <span class="txt">
      <span class="site muted">{p.site}</span>
      {#if p.title}<span class="title">{p.title}</span>{/if}
      {#if p.description}<span class="desc muted">{p.description}</span>{/if}
    </span>
  </button>
{/if}

<style>
  .card { display: flex; align-items: stretch; gap: var(--s3); max-width: 420px; margin-top: var(--s2); padding: 0; overflow: hidden; text-align: left; border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: var(--radius); background: color-mix(in srgb, var(--bg-sunken) 70%, transparent); color: var(--fg); }
  .card:hover { background: var(--bg-hover); }
  img { width: 80px; flex: none; object-fit: cover; }
  .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: var(--s2) var(--s3) var(--s2) var(--s3); }
  .card:has(img) .txt { padding-left: 0; }
  .site { font-size: 11px; }
  .title { font-weight: 600; font-size: 13px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .desc { font-size: 12px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
</style>
