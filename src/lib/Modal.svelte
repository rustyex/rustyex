<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  interface Props { title: string; onclose: () => void; children: Snippet; footer?: Snippet; width?: number }
  let { title, onclose, children, footer, width = 440 }: Props = $props();
  let el = $state<HTMLElement>();
  let previous: HTMLElement | null = null;

  onMount(() => {
    previous = document.activeElement as HTMLElement | null;
    tick().then(() => (el?.querySelector<HTMLElement>("[data-autofocus], input, select, textarea") ?? el?.querySelector<HTMLElement>("button"))?.focus());
    return () => previous?.focus?.();
  });

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); onclose(); return; }
    if (e.key !== "Tab" || !el) return;
    const f = [...el.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select, textarea, [tabindex='0']")].filter((n) => n.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }
</script>

<div class="backdrop" role="presentation" onpointerdown={onclose}>
  <div class="glass dlg" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" bind:this={el} style:width="min({width}px, 92vw)" onpointerdown={(e) => e.stopPropagation()} onkeydown={keydown}>
    <header>
      <h2>{title}</h2>
      <button class="icon-btn sm" onclick={onclose} aria-label="Close"><Icon name="close" size={16} /></button>
    </header>
    <div class="content">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 70; background: var(--overlay); display: grid; place-items: center; animation: fade 0.12s ease-out; }
  .dlg { max-height: 88vh; display: flex; flex-direction: column; background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); animation: pop 0.14s ease-out; }
  header { display: flex; align-items: center; justify-content: space-between; padding: var(--s4) var(--s5) var(--s2); }
  h2 { margin: 0; font-size: 16px; font-weight: 650; }
  .content { padding: var(--s2) var(--s5) var(--s4); overflow-y: auto; display: flex; flex-direction: column; gap: var(--s3); }
  footer { display: flex; justify-content: flex-end; gap: var(--s2); padding: var(--s3) var(--s5); border-top: 1px solid var(--border); }
</style>
