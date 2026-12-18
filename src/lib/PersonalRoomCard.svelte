<script lang="ts">
  import { app, loadPersonalRoom } from "./state.svelte";
  import { callsExternal, startPersonalMeeting } from "./calls/entry";
  import { call } from "./calls/service.svelte";
  import CopyRow from "./CopyRow.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  const p = $derived(app.personal);
  $effect(() => { void loadPersonalRoom(); });
</script>

<div class="card">
  {#if p.status === "loading" || p.status === "idle"}
    <p class="muted">{t("space.room.loading")}</p>
  {:else if p.status === "unavailable"}
    <p class="muted note">{t("space.room.unavailable")}</p>
  {:else if p.status === "error"}
    <p class="muted note">{t("space.room.error", { error: p.error ?? "" })}</p>
    <button class="btn small" onclick={() => loadPersonalRoom(true)}>{t("space.room.retry")}</button>
  {:else if p.data}
    <div class="rows">
      <CopyRow label={t("space.room.link")} value={p.data.link} />
      <CopyRow label={t("space.copy.sip")} value={p.data.sipAddress} mono />
      <CopyRow label={t("space.copy.number")} value={p.data.meetingNumber} mono />
      <CopyRow label={t("space.room.hostPin")} value={p.data.hostPin} mono secret />
    </div>
    <div class="go">
      <button class="btn primary" onclick={() => startPersonalMeeting(p.data!)} disabled={call.status !== "idle"}><Icon name="video" size={16} /> {callsExternal() ? t("space.room.startWebex") : t("space.room.start")}</button>
    </div>
  {/if}
</div>

<style>
  .card { display: flex; flex-direction: column; gap: var(--s3); }
  .rows { display: flex; flex-direction: column; }
  .go { display: flex; }
  .note { margin: 0; }
</style>
