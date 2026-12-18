<script lang="ts">
  import { app, logout } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { t } from "./i18n.svelte";

  let busy = $state(false);
  async function login() {
    busy = true;
    try { await logout(); } finally { busy = false; app.sessionEnded = false; }
  }
</script>

{#if app.sessionEnded}
  <Modal title={t("session.loginAgain")} width={400} onclose={() => (app.sessionEnded = false)}>
    <p class="body">{t("session.relogin.body")}</p>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.sessionEnded = false)}>{t("session.relogin.later")}</button>
      <button class="btn primary" data-autofocus onclick={login} disabled={busy}>{t("session.loginAgain")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .body { margin: 0; color: var(--fg-muted); }
</style>
