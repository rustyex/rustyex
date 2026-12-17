<script lang="ts">
  import { app } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { jumpDialog, jumpToDate } from "./state/spaceTools.svelte";
  import { dateInputValue } from "./state/jumpDate";

  const room = $derived(app.rooms.find((r) => r.id === jumpDialog.roomId));
  let day = $state("");
  $effect(() => { if (jumpDialog.roomId) day = dateInputValue(new Date()); });

  function close() { jumpDialog.roomId = null; }

  function submit(e?: Event) {
    e?.preventDefault();
    if (!room || !day) return;
    const id = room.id;
    const value = day;
    close();
    void jumpToDate(id, value);
  }
</script>

{#if jumpDialog.roomId && room}
  <Modal title="Jump to date" width={360} onclose={close}>
    <form id="jump-form" onsubmit={submit}>
      <label for="jump-day">Show messages from</label>
      <input id="jump-day" type="date" bind:value={day} max={dateInputValue(new Date())} />
      <p class="muted hint">rustyex loads older messages until it reaches this day.</p>
    </form>
    {#snippet footer()}
      <button class="btn" onclick={close}>Cancel</button>
      <button class="btn primary" type="submit" form="jump-form" disabled={!day}>Jump</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .hint { margin: var(--s2) 0 0; font-size: 12px; }
</style>
