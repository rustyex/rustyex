<script lang="ts">
  import { app, logout } from "./state.svelte";
  import Modal from "./Modal.svelte";

  let busy = $state(false);
  async function login() {
    busy = true;
    try { await logout(); } finally { busy = false; app.sessionEnded = false; }
  }
</script>

{#if app.sessionEnded}
  <Modal title="Log in again" width={400} onclose={() => (app.sessionEnded = false)}>
    <p class="body">Your Webex session ended. Log in again to send and receive messages. Your saved messages stay on this computer.</p>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.sessionEnded = false)}>Later</button>
      <button class="btn primary" data-autofocus onclick={login} disabled={busy}>Log in again</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .body { margin: 0; color: var(--fg-muted); }
</style>
