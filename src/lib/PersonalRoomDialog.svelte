<script lang="ts">
  import { app } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import PersonalRoomCard from "./PersonalRoomCard.svelte";
  import { t } from "./i18n.svelte";
</script>

{#if app.personalOpen}
  <Modal title={t("space.room.title")} width={500} onclose={() => (app.personalOpen = false)}>
    <PersonalRoomCard />
    {#snippet footer()}
      <button class="btn" onclick={() => (app.personalOpen = false)}>{t("common.close")}</button>
    {/snippet}
  </Modal>
{/if}
