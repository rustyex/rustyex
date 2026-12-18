<script lang="ts">
  import { app } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { t } from "./i18n.svelte";

  let busy = $state(false);
  async function run() {
    const c = app.confirm;
    if (!c || busy) return;
    busy = true;
    try { await c.run(); } finally { busy = false; app.confirm = null; }
  }
</script>

{#if app.confirm}
  {@const c = app.confirm}
  <Modal title={c.title} width={400} onclose={() => (app.confirm = null)}>
    <p class="body">{c.body}</p>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.confirm = null)}>{t("common.cancel")}</button>
      <button class="btn {c.danger ? 'danger' : 'primary'}" data-autofocus onclick={run} disabled={busy}>{c.label}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .body { margin: 0; color: var(--fg-muted); }
</style>
