<script lang="ts">
  import { app } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { t } from "./i18n.svelte";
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
  <Modal title={t("dialog.jump.title")} width={360} onclose={close}>
    <form id="jump-form" onsubmit={submit}>
      <label for="jump-day">{t("dialog.jump.label")}</label>
      <input id="jump-day" type="date" bind:value={day} max={dateInputValue(new Date())} />
      <p class="muted hint">{t("dialog.jump.hint")}</p>
    </form>
    {#snippet footer()}
      <button class="btn" onclick={close}>{t("common.cancel")}</button>
      <button class="btn primary" type="submit" form="jump-form" disabled={!day}>{t("dialog.jump.submit")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .hint { margin: var(--s2) 0 0; font-size: 12px; }
</style>
