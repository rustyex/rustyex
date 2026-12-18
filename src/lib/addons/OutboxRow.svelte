<script lang="ts">
  // The send state of one pending message. It shows for the synthetic message that outboxMessage()
  // makes, whose id starts with "outbox:". Real messages show nothing.
  import type { AddonProps } from "./index";
  import Icon from "../Icon.svelte";
  import { t as tr, tn } from "../i18n.svelte";
  import { cancelOutbox, held, outbox, outboxLabel, sendOutboxNow } from "../state/outbox.svelte";

  let props: AddonProps = $props();
  const id = $derived(props.message.id.startsWith("outbox:") ? props.message.id.slice(7) : null);
  const item = $derived(id ? (outbox.items.find((i) => i.id === id) ?? null) : null);
  const failed = $derived(item?.state === "failed");
  const isHeld = $derived(item ? !!held[item.id] : false);
  const scheduled = $derived(item?.state === "scheduled" && !isHeld);
</script>

{#if item}
  <div class="row" class:failed role="status" aria-live="polite">
    <Icon name={failed ? "alert" : "clock"} size={14} />
    <span class="label">{outboxLabel(item)}{#if item.files.length > 0} · {tn("media.outbox.file", item.files.length)}{/if}</span>
    <span class="actions">
      {#if scheduled || failed}
        <button class="link" onclick={() => sendOutboxNow(item.id)}>{failed ? tr("media.outbox.retry") : tr("media.outbox.sendNow")}</button>
      {/if}
      {#if item.state !== "sending"}
        <button class="link" onclick={() => cancelOutbox(item.id)}>{tr("common.cancel")}</button>
      {/if}
    </span>
  </div>
{/if}

<style>
  .row { display: flex; align-items: center; gap: var(--s2); margin-top: var(--s1); font-size: 0.857em; color: var(--fg-muted); }
  .row.failed { color: var(--danger); }
  .label { min-width: 0; overflow-wrap: anywhere; }
  .actions { display: inline-flex; gap: var(--s3); margin-left: var(--s1); }
  .link { background: none; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; }
  .link:hover { text-decoration: underline; }
  .failed .link { color: var(--danger); }
</style>
