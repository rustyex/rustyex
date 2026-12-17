<script lang="ts">
  import { app } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import PersonalRoomCard from "./PersonalRoomCard.svelte";
</script>

{#if app.personalOpen}
  <Modal title="My personal room" width={500} onclose={() => (app.personalOpen = false)}>
    <PersonalRoomCard />
    {#snippet footer()}
      <button class="btn" onclick={() => (app.personalOpen = false)}>Close</button>
    {/snippet}
  </Modal>
{/if}
