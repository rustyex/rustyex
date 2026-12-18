<script lang="ts">
  import { t } from "./i18n.svelte";
  import type { Snippet } from "svelte";
  import { copyText } from "./state.svelte";
  import Icon from "./Icon.svelte";

  interface Props { label: string; value: string | null | undefined; mono?: boolean; extra?: Snippet; /** Show dots instead of the value until the user clicks Show. */ secret?: boolean }
  let { label, value, mono = false, extra, secret = false }: Props = $props();
  let shown = $state(false);
</script>

{#if value}
  <div class="row">
    <span class="lab">{label}</span>
    <span class="val" class:mono>{secret && !shown ? "••••••" : value}</span>
    <span class="acts">
      {#if secret}
        <button class="icon-btn sm" onclick={() => (shown = !shown)} aria-label={t(shown ? "misc.hideNamed" : "misc.showNamed", { label })} title={t(shown ? "misc.hide" : "misc.show")}><Icon name={shown ? "eye-off" : "eye"} size={14} /></button>
      {/if}
      {#if extra}{@render extra()}{/if}
      <button class="icon-btn sm" onclick={() => copyText(value)} aria-label={t("misc.copyNamed", { label })} title={t("misc.copy")}><Icon name="copy" size={14} /></button>
    </span>
  </div>
{/if}

<style>
  .row { display: grid; grid-template-columns: 120px minmax(0, 1fr) auto; align-items: center; gap: var(--s2); padding: 5px 0; border-bottom: 1px solid var(--border); }
  .row:last-child { border-bottom: 0; }
  .lab { color: var(--fg-muted); font-size: 12px; }
  .val { overflow-wrap: anywhere; min-width: 0; }
  .mono { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: 12px; }
  .acts { display: inline-flex; gap: 2px; }
</style>
