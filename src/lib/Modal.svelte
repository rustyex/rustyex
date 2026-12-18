<script lang="ts">
  import { t } from "./i18n.svelte";
  import { onMount, tick, type Snippet } from "svelte";
  import Icon from "./Icon.svelte";

  interface Props { title: string; onclose: () => void; children: Snippet; footer?: Snippet; width?: number; /** Opens the dialog next to this point instead of the center. */ anchor?: { x: number; y: number } | null }
  let { title, onclose, children, footer, width = 440, anchor = null }: Props = $props();
  let pos = $state<{ left: number; top: number } | null>(null);
  $effect(() => {
    if (!anchor || !el) { pos = null; return; }
    const w = el.offsetWidth, h = el.offsetHeight, m = 12;
    const above = anchor.y - 6 - h;
    const top = anchor.y + h + m > innerHeight && above > m ? above : anchor.y;
    pos = { left: Math.max(m, Math.min(anchor.x, innerWidth - w - m)), top: Math.max(m, Math.min(top, innerHeight - h - m)) };
  });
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

<div class="backdrop" class:anchored={!!anchor} role="presentation" onpointerdown={onclose}>
  <div class="glass dlg" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" bind:this={el} style:width="min({width}px, 92vw)" style:position={pos ? "fixed" : undefined} style:left={pos ? pos.left + "px" : undefined} style:top={pos ? pos.top + "px" : undefined} onpointerdown={(e) => e.stopPropagation()} onkeydown={keydown}>
    <div class="head">
      <h2>{title}</h2>
      <button class="icon-btn sm" onclick={onclose} aria-label={t("common.close")}><Icon name="close" size={16} /></button>
    </div>
    <div class="content">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 70; background: var(--overlay); display: grid; place-items: center; animation: fade 0.12s ease-out; }
  .backdrop.anchored { background: transparent; }
  .dlg { max-height: 88vh; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-glass-lg); animation: pop 0.18s cubic-bezier(0.32, 0.72, 0, 1); }
  .head { display: flex; align-items: center; justify-content: space-between; padding: var(--s4) var(--s5) var(--s2); }
  h2 { margin: 0; font-size: 16px; font-weight: 650; }
  .content { padding: var(--s2) var(--s5) var(--s4); overflow-y: auto; display: flex; flex-direction: column; gap: var(--s3); }
  footer { display: flex; justify-content: flex-end; gap: var(--s2); padding: var(--s3) var(--s5); border-top: 1px solid var(--border); }
</style>
