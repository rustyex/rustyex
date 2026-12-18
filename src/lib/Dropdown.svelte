<script lang="ts" module>
  import type { IconName } from "./Icon.svelte";
  export interface MenuItem {
    label: string; icon?: IconName; run: () => void; danger?: boolean; disabled?: boolean; separatorBefore?: boolean;
    /** Rows of a submenu. Picking the row shows them in place of the list, with a Back row on top. */
    submenu?: MenuItem[];
  }
</script>

<script lang="ts">
  import { t } from "./i18n.svelte";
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
  // The row whose submenu is open. Null shows the top level.
  let sub = $state<MenuItem | null>(null);
  // The submenu keeps the width of the top level, so the menu does not jump.
  let lockW = $state(0);
  const shown = $derived(sub?.submenu ?? items);

  async function toggle() {
    if (open) { close(); return; }
    open = true;
    await tick();
    menuEl?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }
  function close() { open = false; sub = null; lockW = 0; }
  function focusRow(label?: string) {
    const rows = [...(menuEl?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    ((label && rows.find((b) => b.dataset.label === label)) || rows.find((b) => !b.classList.contains("back")))?.focus();
  }
  async function enter(it: MenuItem) { lockW = menuEl?.offsetWidth ?? 0; sub = it; await tick(); focusRow(); }
  async function back() { const parent = sub?.label; sub = null; await tick(); focusRow(parent); }
  function closeAndRefocus() { close(); void tick().then(() => trigger?.focus()); }
  function pick(it: MenuItem) {
    if (it.disabled) return;
    if (it.submenu) { void enter(it); return; }
    close();
    it.run();
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); closeAndRefocus(); return; }
    if (e.key === "Tab") { close(); return; }
    if (e.key === "ArrowLeft" && sub) { e.preventDefault(); void back(); return; }
    if (e.key === "ArrowRight") {
      const it = shown.find((i) => i.label === (document.activeElement as HTMLElement | null)?.dataset.label);
      if (it?.submenu && !it.disabled) { e.preventDefault(); void enter(it); }
      return;
    }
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
    <div class="glass menu {placement}" role="menu" aria-label={sub ? sub.label : label} tabindex="-1" bind:this={menuEl} style:min-width={lockW ? lockW + "px" : undefined} onkeydown={keydown}>
      {#if sub}
        <button role="menuitem" class="back" onclick={back}>
          <span class="flip"><Icon name="chevron" size={12} /></span>
          <span><span class="sr-only">{t("dropdown.backFrom")}</span> {sub.label}</span>
        </button>
        <hr />
      {/if}
      {#each shown as it (it.label)}
        {#if it.separatorBefore}<hr />{/if}
        <button role="menuitem" data-label={it.label} class:danger={it.danger} disabled={it.disabled} aria-haspopup={it.submenu ? "menu" : undefined} onclick={() => pick(it)}>
          {#if it.icon}<Icon name={it.icon} size={15} />{/if}
          <span>{it.label}</span>
          {#if it.submenu}<span class="chev"><Icon name="chevron" size={12} /></span>{/if}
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
  button.back { font-weight: 600; }
  .flip { display: inline-flex; transform: scaleX(-1); color: var(--fg-muted); }
  .chev { margin-left: auto; padding-left: var(--s3); display: inline-flex; color: var(--fg-muted); }
  hr { border: 0; border-top: 1px solid var(--border); margin: var(--s1) 0; width: 100%; }
</style>
