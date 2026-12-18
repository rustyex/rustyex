<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import type { MenuItem } from "./menus/types";
  import { localeWidth } from "./i18n.svelte";

  interface Props {
    items: MenuItem[];
    /** Anchor point. */
    x: number;
    y: number;
    /** "left" opens to the right of the anchor. "right" opens to the left of it. */
    align?: "left" | "right";
    width?: number;
    label: string;
    onclose: () => void;
    /** Shown above the items. */
    header?: Snippet;
    /** Replaces the items, for a sub panel. */
    panel?: Snippet;
    /** Row count of the panel, for the position. Defaults to the item count. */
    rows?: number;
    /** Extra height in px for the position. */
    extra?: number;
    /** A change of this value moves the focus to the first row. */
    focusKey?: unknown;
  }
  let { items, x, y, align = "left", width: baseWidth = 232, label, onclose, header, panel, rows, extra = 24, focusKey }: Props = $props();
  const width = $derived(localeWidth(baseWidth));

  let el = $state<HTMLElement>();
  // The focus returns to the element that opened the menu when the menu closes.
  onMount(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => { if (opener && opener !== document.body && opener.isConnected) opener.focus(); };
  });

  const pos = $derived.by(() => {
    const h = (rows ?? items.length) * 32 + extra;
    const left = align === "right" ? x - width : x;
    return { x: Math.max(8, Math.min(left, window.innerWidth - width - 8)), y: Math.max(8, Math.min(y, window.innerHeight - h - 8)) };
  });

  $effect(() => {
    void focusKey;
    void panel;
    tick().then(() => el?.querySelector<HTMLElement>("button, input")?.focus());
  });

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); onclose(); return; }
    if (e.key === "Tab") { onclose(); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const list = [...(el?.querySelectorAll<HTMLElement>("button:not(:disabled), input") ?? [])];
    const i = list.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : list.length - 1;
    const next = list[(step + list.length) % list.length];
    next?.focus();
    e.preventDefault();
  }
</script>

<div class="backdrop" role="presentation" onpointerdown={onclose} oncontextmenu={(e) => { e.preventDefault(); onclose(); }}></div>
<div class="glass menu" role="menu" aria-label={label} tabindex="-1" bind:this={el} style:left="{pos.x}px" style:top="{pos.y}px" style:width="{width}px" onkeydown={keydown}>
  {@render header?.()}
  {#if panel}
    {@render panel()}
  {:else}
    {#each items as it (it.label)}
      {#if it.sep}<hr />{/if}
      <button role="menuitem" class:danger={it.danger} disabled={it.disabled} onclick={it.run}>
        <Icon name={it.icon} size={15} /> {it.label}
        {#if it.sub}<span class="chev"><Icon name="chevron" size={12} /></span>{/if}
      </button>
    {/each}
  {/if}
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 50; }
  .menu { position: fixed; z-index: 51; padding: var(--s1); border: 1px solid var(--border); border-radius: var(--radius-glass); display: flex; flex-direction: column; gap: 1px; animation: pop 0.1s ease-out; }
  .menu :global(button) { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 8px; text-align: left; }
  .menu :global(button:hover:not(:disabled)), .menu :global(button:focus-visible) { background: var(--bg-hover); }
  .menu :global(button.danger) { color: var(--danger); }
  .menu :global(button:disabled) { opacity: 0.45; }
  .menu :global(hr) { border: 0; border-top: 1px solid var(--border); margin: 3px 0; }
  .chev { margin-left: auto; color: var(--fg-muted); display: inline-flex; }
</style>
