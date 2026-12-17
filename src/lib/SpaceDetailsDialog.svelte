<script lang="ts">
  import { app, loadDetails, saveSpace, setSpaceAnnouncementOnly } from "./state.svelte";
  import { openInBrowser } from "./calls/entry";
  import { formatDay, spaceDeepLink } from "./util";
  import Modal from "./Modal.svelte";
  import CopyRow from "./CopyRow.svelte";
  import Icon from "./Icon.svelte";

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
  <Modal title="Space details" width={520} onclose={() => (app.detailsRoomId = null)}>
    <h3 class="name">{d?.title ?? room.title}</h3>
    {#if !d}<p class="muted">Loading...</p>{/if}
    {#if d && !d.isDirect}
      <label class="lab" for="sd-desc">Description</label>
      <textarea id="sd-desc" bind:value={description} rows="3" maxlength="1000" placeholder={canEdit ? "Add a description" : "No description"} readonly={!canEdit}></textarea>
      {#if canEdit && dirty}
        <div class="save"><button class="btn small primary" onclick={save} disabled={busy}>{busy ? "Saving..." : "Save description"}</button><button class="btn small" onclick={() => (description = d.description ?? "")}>Revert</button></div>
      {/if}
    {/if}
    {#if d && !d.isDirect}
      <label class="announce">
        <input type="checkbox" checked={d.isAnnouncementOnly} disabled={!d.isModerator} onchange={(e) => void setSpaceAnnouncementOnly(d.id, e.currentTarget.checked)} />
        <span>Announcement mode. Only moderators can post.</span>
      </label>
      {#if !d.isModerator}<p class="muted hint">Only moderators can change this.</p>{/if}
    {/if}
    <div class="rows">
      <CopyRow label="Space ID" value={room.id} mono />
      {#if d}
        {#snippet openMeeting()}
          <button class="icon-btn sm" onclick={() => openInBrowser(d.meetingLink)} aria-label="Open meeting link in browser" title="Open in browser"><Icon name="external" size={14} /></button>
        {/snippet}
        <CopyRow label="Meeting link" value={d.meetingLink} extra={openMeeting} />
        <CopyRow label="SIP address" value={d.sipAddress} mono />
        <CopyRow label="Meeting number" value={d.meetingNumber} mono />
        <CopyRow label="Creator" value={d.creatorName ?? d.creatorId} />
        <CopyRow label="Created" value={formatDay(d.created)} />
        <CopyRow label="Team" value={d.teamName} />
      {/if}
      <CopyRow label="Webex link" value={spaceDeepLink(room.id)} mono />
    </div>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.detailsRoomId = null)}>Close</button>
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
