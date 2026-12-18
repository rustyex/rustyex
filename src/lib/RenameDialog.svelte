<script lang="ts">
  import { t } from "./i18n.svelte";
  import { app, saveSpace } from "./state.svelte";
  import Modal from "./Modal.svelte";

  const room = $derived(app.rooms.find((r) => r.id === (app.editRoomId ?? app.selectedId)));
  let title = $state("");
  let description = $state("");
  let busy = $state(false);
  $effect(() => {
    if (app.dialog === "rename") { title = room?.title ?? ""; description = room?.description ?? ""; }
  });

  function close() { app.dialog = null; app.editRoomId = null; }

  async function submit(e?: Event) {
    e?.preventDefault();
    const t = title.trim();
    if (!room || !t || busy) return;
    if (t === room.title && description.trim() === (room.description ?? "")) { close(); return; }
    busy = true;
    const ok = await saveSpace(room.id, t, description.trim());
    busy = false;
    if (ok) close();
  }
</script>

{#if app.dialog === "rename" && room}
  <Modal title={t("dlg.editSpace")} width={420} onclose={close}>
    <form id="rename-form" onsubmit={submit}>
      <label for="rn-title">{t("dlg.spaceName")}</label>
      <input id="rn-title" bind:value={title} maxlength="140" autocomplete="off" />
      <label for="rn-desc">{t("space.details.description")}</label>
      <textarea id="rn-desc" bind:value={description} rows="3" maxlength="1000" placeholder={t("dlg.descPh")}></textarea>
    </form>
    {#snippet footer()}
      <button class="btn" onclick={close}>{t("common.cancel")}</button>
      <button class="btn primary" type="submit" form="rename-form" disabled={!title.trim() || busy}>{t("common.save")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  form { display: flex; flex-direction: column; gap: var(--s2); }
  label { font-weight: 600; margin-top: var(--s1); }
  textarea { resize: vertical; }
</style>
