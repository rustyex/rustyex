<script lang="ts">
  import { app, dismissToast } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import { t as tr } from "./i18n.svelte";
</script>

<div class="toasts" aria-live="polite">
  {#each app.toasts as t (t.id)}
    <div class="glass toast" role="status">
      <span class="text">{t.text}</span>
      {#if t.action}
        <button class="btn small primary" onclick={() => { t.action?.run(); dismissToast(t.id); }}>{t.action.label}</button>
      {/if}
      {#each t.more ?? [] as a (a.label)}
        <button class="btn small" onclick={() => { a.run(); dismissToast(t.id); }}>{a.label}</button>
      {/each}
      <button class="icon-btn sm" onclick={() => dismissToast(t.id)} aria-label={tr("common.dismiss")}><Icon name="close" size={14} /></button>
    </div>
  {/each}
</div>

<style>
  .toasts { position: fixed; right: var(--s4); bottom: var(--s4); z-index: 90; display: flex; flex-direction: column; gap: var(--s2); align-items: flex-end; pointer-events: none; }
  .toast { pointer-events: auto; display: flex; align-items: center; gap: var(--s2); max-width: 420px; padding: var(--s2) var(--s2) var(--s2) var(--s3); border: 1px solid var(--border-strong); border-radius: var(--radius-glass); animation: pop 0.14s ease-out; }
  .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
</style>
