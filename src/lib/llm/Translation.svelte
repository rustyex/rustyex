<script lang="ts">
  import { device, t as tr } from "../i18n.svelte";
  // The translation of one message. It shows below the original and stays in memory only.
  import { hideTranslation, translationOf } from "../state/assist.svelte";

  let { messageId }: { messageId: string } = $props();
  const t = $derived(translationOf(messageId));
</script>

{#if t}
  <div class="tr" role="region" aria-label={tr("misc.tr.region", { language: t.language })}>
    <div class="head muted">
      <span>{tr("misc.tr.head", { language: t.language, device: device() })}</span>
      <button type="button" class="hide" onclick={() => hideTranslation(messageId)} aria-label={tr("misc.tr.hideAria")}>{tr("misc.hide")}</button>
    </div>
    {#if t.status === "running"}
      <p class="muted" role="status">{tr("misc.tr.running")}</p>
    {:else if t.status === "error"}
      <p class="err" role="alert">{tr("misc.tr.failed", { error: t.error ?? "" })}</p>
    {:else}
      <p class="txt">{t.text}</p>
    {/if}
  </div>
{/if}

<style>
  .tr { margin: var(--s1) 0; padding: var(--s1) var(--s3); border-left: 2px solid var(--accent); background: var(--bg-sunken); border-radius: 0 var(--radius-sm) var(--radius-sm) 0; font-size: 13px; }
  .head { display: flex; align-items: center; gap: var(--s3); font-size: 12px; }
  .hide { margin-left: auto; font-size: 12px; color: var(--fg-muted); text-decoration: underline; }
  .hide:hover { color: var(--accent); }
  p { margin: 2px 0 0; }
  .txt { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.45; }
  .err { color: var(--danger); }
  .muted { color: var(--fg-muted); }
</style>
