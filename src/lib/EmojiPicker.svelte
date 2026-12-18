<script lang="ts">
  // Emoji picker with category tabs, search, skin tones and a GIF tab.
  // The logic is in emoji/model.ts. This file draws it and handles the keys.
  import { onMount, tick } from "svelte";
  import { slidePill } from "./pill";
  import { loadEmoji } from "./emoji/data";
  import GifPanel from "./GifPanel.svelte";
  import { t as tr } from "./i18n.svelte";
  import type { GifItem } from "./emoji/gif";
  import {
    CATEGORIES, COLS, HEAD_H, TONES, activeCategory, browseLayout, listLayout, loadRecent, loadTone, moveCursor,
    pushRecent, saveRecent, saveTone, search, visibleRange, withTone, type Emoji,
  } from "./emoji/model";

  interface Props {
    onpick: (emoji: string) => void;
    onclose: () => void;
    /** Shows the GIF tab. Only the composer sets it. */
    ongif?: (g: GifItem) => void;
    /** Shows only these emoji, without tabs. For reactions, which Webex limits to a fixed set. */
    allowed?: string[];
  }
  let { onpick, onclose, ongif, allowed }: Props = $props();

  let groups = $state<Emoji[][] | null>(null);
  let mode = $state<"emoji" | "gif">("emoji");
  let query = $state("");
  let tone = $state(loadTone());
  let recent = $state(loadRecent());
  let toneOpen = $state(false);
  let cursor = $state(0);
  let kbd = $state(false);
  let activeCat = $state(0);
  let scrollTop = $state(0);
  let viewH = $state(300);
  let searchEl = $state<HTMLInputElement>();
  let scroller = $state<HTMLDivElement>();
  let lockUntil = 0;
  let frame = 0;

  onMount(() => {
    searchEl?.focus();
    void loadEmoji().then((g) => (groups = g));
  });

  const all = $derived(groups?.flat() ?? []);
  const byChar = $derived.by(() => {
    const m = new Map<string, Emoji>();
    for (const e of all) { m.set(e.char, e); for (const s of e.skins) m.set(s, e); }
    return m;
  });
  // A recent pick keeps the tone it had. A fixed copy of the emoji has no skins.
  const recentEmoji = $derived(recent.flatMap((c) => { const e = byChar.get(c); return e ? [{ ...e, char: c, skins: [] }] : []; }));
  const allowedEmoji = $derived((allowed ?? []).map((c): Emoji => { const e = byChar.get(c); return { char: c, name: e?.name ?? c, hay: e?.hay ?? c, skins: [] }; }));

  const layout = $derived.by(() => {
    const q = query.trim();
    if (allowed) return listLayout(q ? search(allowedEmoji, q) : allowedEmoji, tr("media.emoji.noReaction"));
    if (!groups) return listLayout([], "");
    return q ? listLayout(search(all, q), tr("media.emoji.noEmoji")) : browseLayout(groups, recentEmoji, COLS, tr("media.emoji.recentEmpty"));
  });
  const range = $derived(visibleRange(layout.rows, scrollTop, viewH));
  const visible = $derived(layout.rows.slice(range[0], range[1] + 1));
  const browsing = $derived(!allowed && mode === "emoji" && !query.trim());

  const show = (e: Emoji) => withTone(e, tone);

  function pick(e: Emoji) {
    const c = show(e);
    if (!allowed) { recent = pushRecent(recent, c); saveRecent(recent); }
    onpick(c);
  }

  function pickGif(g: GifItem) { ongif?.(g); }

  function setTone(t: number) { tone = t; saveTone(t); toneOpen = false; searchEl?.focus(); }

  // A new query or tone starts at the first emoji.
  $effect(() => { void query; cursor = 0; kbd = false; if (scroller) { scroller.scrollTop = 0; scrollTop = 0; activeCat = 0; } });

  function onscroll() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!scroller) return;
      scrollTop = scroller.scrollTop;
      if (browsing && performance.now() > lockUntil) activeCat = activeCategory(layout, scrollTop);
    });
  }

  async function goTab(i: number) {
    if (mode !== "emoji" || query) { mode = "emoji"; query = ""; await tick(); }
    activeCat = i;
    lockUntil = performance.now() + 300;
    const top = layout.tops[i] ?? 0;
    if (scroller) { scroller.scrollTop = top; scrollTop = top; }
    searchEl?.focus();
  }

  function goGif() { mode = "gif"; query = ""; toneOpen = false; searchEl?.focus(); }

  function reveal(idx: number) {
    if (!scroller) return;
    const row = layout.rows[layout.rowOf[idx]];
    if (!row) return;
    const prev = layout.rows[layout.rowOf[idx] - 1];
    const top = row.top - (prev?.kind === "head" ? HEAD_H : 0);
    if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (row.top + row.h > scroller.scrollTop + viewH) scroller.scrollTop = row.top + row.h - viewH;
    scrollTop = scroller.scrollTop;
    if (browsing) activeCat = activeCategory(layout, scrollTop);
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (toneOpen) { toneOpen = false; searchEl?.focus(); } else onclose();
      return;
    }
    if (mode !== "emoji") return;
    if (e.key === "Enter") {
      const em = layout.flat[cursor];
      if (em) { e.preventDefault(); pick(em); }
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      kbd = true;
      cursor = moveCursor(cursor, e.key, layout.flat.length);
      reveal(cursor);
    }
  }
</script>

<div class="backdrop" role="presentation" onpointerdown={onclose}></div>
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="glass picker" role="dialog" aria-label={allowed ? tr("media.reactions") : tr("media.emoji.title")} tabindex="-1" onkeydown={keydown}>
  <div class="top">
    <input
      bind:this={searchEl}
      class="q"
      type="search"
      autocomplete="off"
      spellcheck="false"
      placeholder={mode === "gif" ? tr("media.emoji.searchGifs") : allowed ? tr("media.emoji.searchReactions") : tr("media.emoji.searchEmoji")}
      aria-label={mode === "gif" ? tr("media.emoji.searchGifs") : tr("media.emoji.searchEmoji")}
      aria-activedescendant={mode === "emoji" && layout.flat[cursor] ? "emo-" + cursor : undefined}
      bind:value={query}
    />
    {#if !allowed && mode === "emoji"}
      <button type="button" class="tone-btn" title={tr("media.emoji.skinTone")} aria-label={tr("media.emoji.skinTone")} aria-expanded={toneOpen} onclick={() => (toneOpen = !toneOpen)}>{TONES[tone].swatch}</button>
    {/if}
    {#if toneOpen}
      <div class="tones" role="menu" aria-label={tr("media.emoji.skinTone")}>
        {#each TONES as t (t.id)}
          <button type="button" role="menuitemradio" aria-checked={tone === t.id} class:on={tone === t.id} title={tr(t.labelKey)} aria-label={tr(t.labelKey)} onclick={() => setTone(t.id)}>{t.swatch}</button>
        {/each}
      </div>
    {/if}
  </div>

  {#if !allowed}
    <div class="tabs" role="tablist" aria-label={tr("media.emoji.categories")} use:slidePill>
      {#each CATEGORIES as c, i (c.id)}
        {@const on = mode === "emoji" && browsing && activeCat === i}
        <button type="button" role="tab" class="tab" aria-selected={on} tabindex={on ? 0 : -1} title={tr(c.labelKey)} aria-label={tr(c.labelKey)} onclick={() => goTab(i)}>{c.icon}</button>
      {/each}
      {#if ongif}
        <button type="button" role="tab" class="tab gif" aria-selected={mode === "gif"} tabindex={mode === "gif" ? 0 : -1} title={tr("media.emoji.gifs")} aria-label={tr("media.emoji.gifs")} onclick={goGif}>GIF</button>
      {/if}
    </div>
  {/if}

  {#if mode === "gif" && ongif}
    <GifPanel {query} onpick={pickGif} {onclose} />
  {:else}
    <div class="scroll" bind:this={scroller} bind:clientHeight={viewH} {onscroll}>
      <div class="space" style:height="{layout.height}px">
        {#each visible as row (row.top)}
          {#if row.kind === "head"}
            <div class="head" style:top="{row.top}px" style:height="{row.h}px">{CATEGORIES[row.cat] ? tr(CATEGORIES[row.cat].labelKey) : row.label}</div>
          {:else if row.kind === "note"}
            <div class="empty" style:top="{row.top}px" style:height="{row.h}px">{row.text}</div>
          {:else}
            <div class="row" role="presentation" style:top="{row.top}px" style:height="{row.h}px">
              {#each row.items as e, k (k)}
                {@const idx = row.first + k}
                <button type="button" tabindex="-1" id="emo-{idx}" class="em" class:cur={kbd && cursor === idx} title={e.name} aria-label={e.name} onclick={() => pick(e)}>{show(e)}</button>
              {/each}
            </div>
          {/if}
        {/each}
        {#if !groups && !allowed}<div class="empty" style:top="0px" style:height="34px">{tr("media.loading")}</div>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 50; }
  .picker { position: absolute; z-index: 51; bottom: calc(100% + var(--s2)); left: var(--s2); width: 346px; height: 400px; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-glass); animation: pop 0.1s ease-out; }
  .top { position: relative; display: flex; gap: var(--s2); align-items: center; padding: var(--s2); }
  .q { flex: 1; min-width: 0; }
  .tone-btn { flex: none; width: 32px; height: 32px; display: grid; place-items: center; font-size: 18px; border-radius: var(--radius-sm); }
  .tone-btn:hover, .tone-btn[aria-expanded="true"] { background: var(--bg-hover); }
  .tones { position: absolute; z-index: 2; top: calc(100% - var(--s1)); right: var(--s2); display: flex; gap: 2px; padding: var(--s1); background: var(--bg-elev); border: 1px solid var(--border-strong); border-radius: var(--radius); box-shadow: var(--shadow); }
  .tones button { width: 30px; height: 30px; display: grid; place-items: center; font-size: 17px; border-radius: var(--radius-sm); }
  .tones button:hover, .tones button.on { background: var(--accent-soft); }
  .tabs { display: flex; gap: 2px; padding: 0 var(--s2) var(--s1); border-bottom: 1px solid var(--border); }
  .tabs :global(.pill-ind) { border-radius: var(--radius-sm); background: var(--accent-soft); }
  .tab { flex: 1; min-width: 0; height: 30px; display: grid; place-items: center; font-size: 16px; border-radius: var(--radius-sm); filter: grayscale(0.6); opacity: 0.8; transition: filter 0.12s, opacity 0.12s; }
  .tab:hover, .tab[aria-selected="true"] { filter: none; opacity: 1; }
  .tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .tab.gif { flex: none; padding: 0 var(--s2); font-size: 12px; font-weight: 700; letter-spacing: 0.03em; color: var(--fg-muted); filter: none; }
  .tab.gif[aria-selected="true"] { color: var(--accent); }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 0 var(--s2); }
  .space { position: relative; }
  .head, .empty, .row { position: absolute; left: 0; right: 0; }
  .head { display: flex; align-items: flex-end; padding-bottom: 2px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--fg-muted); }
  .empty { display: flex; align-items: center; font-size: 12px; color: var(--fg-muted); }
  .row { display: grid; grid-template-columns: repeat(9, 34px); }
  .em { width: 34px; height: 34px; display: grid; place-items: center; font-size: 20px; line-height: 1; border-radius: var(--radius-sm); }
  .em:hover { background: var(--bg-hover); }
  .em.cur { background: var(--accent-soft); outline: 2px solid var(--accent); outline-offset: -2px; }
</style>
