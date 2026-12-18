<script lang="ts">
  import { app, loadDetails, saveSpace, setSpaceAnnouncementOnly } from "./state.svelte";
  import { openInBrowser } from "./calls/entry";
  import { formatDay, spaceDeepLink } from "./util";
  import Modal from "./Modal.svelte";
  import CopyRow from "./CopyRow.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  const roomId = $derived(app.detailsRoomId);
  const room = $derived(app.rooms.find((r) => r.id === roomId));
  const d = $derived(roomId ? app.details[roomId] : undefined);
  let description = $state("");
  let busy = $state(false);
  let loadedFor = "";

  // Fill the editor once per opened space.
  $effect(() => {
    if (!roomId) { loadedFor = ""; return; }
    const text = d?.description ?? room?.description ?? "";
    if (loadedFor !== roomId && (d || room)) { description = text; loadedFor = roomId; }
  });
  $effect(() => { if (roomId && !app.details[roomId]) void loadDetails(roomId); });

  const dirty = $derived(description.trim() !== (d?.description ?? room?.description ?? "").trim());
  const canEdit = $derived(!!d && !d.isDirect && (!d.isLocked || d.isModerator));

  async function save() {
    if (!room || !d || busy) return;
    busy = true;
    await saveSpace(room.id, d.title || room.title, description.trim());
    busy = false;
  }
</script>

{#if roomId && room}
  <Modal title={t("menu.details")} width={520} onclose={() => (app.detailsRoomId = null)}>
    <h3 class="name">{d?.title ?? room.title}</h3>
    {#if !d}<p class="muted">{t("common.loading")}</p>{/if}
    {#if d && !d.isDirect}
      <label class="lab" for="sd-desc">{t("space.details.description")}</label>
      <textarea id="sd-desc" bind:value={description} rows="3" maxlength="1000" placeholder={canEdit ? t("space.details.addDescription") : t("space.details.noDescription")} readonly={!canEdit}></textarea>
      {#if canEdit && dirty}
        <div class="save"><button class="btn small primary" onclick={save} disabled={busy}>{busy ? t("space.details.saving") : t("space.details.saveDescription")}</button><button class="btn small" onclick={() => (description = d.description ?? "")}>{t("space.details.revert")}</button></div>
      {/if}
    {/if}
    {#if d && !d.isDirect}
      <label class="announce">
        <input type="checkbox" checked={d.isAnnouncementOnly} disabled={!d.isModerator} onchange={(e) => void setSpaceAnnouncementOnly(d.id, e.currentTarget.checked)} />
        <span>{t("space.details.announce")}</span>
      </label>
      {#if !d.isModerator}<p class="muted hint">{t("space.details.modOnly")}</p>{/if}
    {/if}
    <div class="rows">
      <CopyRow label={t("space.details.spaceId")} value={room.id} mono />
      {#if d}
        {#snippet openMeeting()}
          <button class="icon-btn sm" onclick={() => openInBrowser(d.meetingLink)} aria-label={t("space.details.openMeeting")} title={t("space.details.openBrowser")}><Icon name="external" size={14} /></button>
        {/snippet}
        <CopyRow label={t("space.details.meetingLink")} value={d.meetingLink} extra={openMeeting} />
        <CopyRow label={t("space.copy.sip")} value={d.sipAddress} mono />
        <CopyRow label={t("space.copy.number")} value={d.meetingNumber} mono />
        <CopyRow label={t("space.details.creator")} value={d.creatorName ?? d.creatorId} />
        <CopyRow label={t("space.details.created")} value={formatDay(d.created)} />
        <CopyRow label={t("space.details.team")} value={d.teamName} />
      {/if}
      <CopyRow label={t("space.details.webexLink")} value={spaceDeepLink(room.id)} mono />
    </div>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.detailsRoomId = null)}>{t("common.close")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .name { margin: 0; font-size: 18px; font-weight: 650; overflow-wrap: anywhere; }
  .lab { font-weight: 600; margin-top: var(--s1); }
  textarea { resize: vertical; }
  .announce { display: flex; align-items: center; gap: var(--s2); margin-top: var(--s2); }
  .hint { margin: 0; font-size: 12px; }
  .save { display: flex; gap: var(--s2); }
  .rows { margin-top: var(--s2); border-top: 1px solid var(--border); }
</style>
