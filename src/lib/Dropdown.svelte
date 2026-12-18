<script lang="ts" module>
  import type { IconName } from "./Icon.svelte";
  export interface MenuItem { label: string; icon?: IconName; run: () => void; danger?: boolean; disabled?: boolean; separatorBefore?: boolean }
</script>

<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    items: MenuItem[];
    label: string;
    icon?: IconName;
    placement?: "down-left" | "down-right" | "right";
    children?: Snippet;
    triggerClass?: string;
  }
  let { items, label, icon = "more", placement = "down-right", children, triggerClass = "icon-btn" }: Props = $props();
  let open = $state(false);
  let menuEl = $state<HTMLElement>();
  let trigger = $state<HTMLElement>();

  async function toggle() {
    open = !open;
    if (open) { await tick(); menuEl?.querySelector<HTMLElement>("button:not(:disabled)")?.focus(); }
  }
  function close() { open = false; }
  function closeAndRefocus() { close(); void tick().then(() => trigger?.focus()); }
  function pick(it: MenuItem) { if (it.disabled) return; close(); it.run(); }
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); closeAndRefocus(); return; }
    if (e.key === "Tab") { close(); return; }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const els = [...(menuEl?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : els.length - 1;
    els[(step + els.length) % els.length]?.focus();
    e.preventDefault();
  }
</script>

<span class="dd">
  <button class={triggerClass} bind:this={trigger} onclick={toggle} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}>
    {#if children}{@render children()}{:else}<Icon name={icon} />{/if}
  </button>
  {#if open}
    <div class="backdrop" role="presentation" onpointerdown={close}></div>
    <div class="glass menu {placement}" role="menu" aria-label={label} tabindex="-1" bind:this={menuEl} onkeydown={keydown}>
      {#each items as it (it.label)}
        {#if it.separatorBefore}<hr />{/if}
        <button role="menuitem" class:danger={it.danger} disabled={it.disabled} onclick={() => pick(it)}>
          {#if it.icon}<Icon name={it.icon} size={15} />{/if}
          <span>{it.label}</span>
        </button>
      {/each}
    </div>
  {/if}
</span>

<style>
  .dd { position: relative; display: inline-flex; }
  .backdrop { position: fixed; inset: 0; z-index: 50; }
  .menu {
    position: absolute; z-index: 51; min-width: 200px; padding: var(--s1);
    border: 1px solid var(--border); border-radius: var(--radius-glass);
    display: flex; flex-direction: column; gap: 1px; animation: pop 0.1s ease-out;
  }
  .down-right { top: calc(100% + 4px); right: 0; }
  .down-left { top: calc(100% + 4px); left: 0; }
  .right { left: calc(100% + 8px); top: 0; }
  button[role="menuitem"] { display: flex; align-items: center; gap: var(--s2); padding: 6px var(--s2); border-radius: 8px; white-space: nowrap; }
  button[role="menuitem"]:hover:not(:disabled), button[role="menuitem"]:focus-visible { background: var(--bg-hover); }
  button[role="menuitem"]:disabled { opacity: 0.45; cursor: default; }
  button.danger { color: var(--danger); }
  hr { border: 0; border-top: 1px solid var(--border); margin: var(--s1) 0; width: 100%; }
</style>
