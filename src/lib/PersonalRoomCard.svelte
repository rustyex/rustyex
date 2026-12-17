<script lang="ts">
  import { app, loadPersonalRoom } from "./state.svelte";
  import { callsExternal, startPersonalMeeting } from "./calls/entry";
  import { call } from "./calls/service.svelte";
  import CopyRow from "./CopyRow.svelte";
  import Icon from "./Icon.svelte";

  const p = $derived(app.personal);
  $effect(() => { void loadPersonalRoom(); });
</script>

<div class="card">
  {#if p.status === "loading" || p.status === "idle"}
    <p class="muted">Loading your personal room...</p>
  {:else if p.status === "unavailable"}
    <p class="muted note">Your personal room is not available. Webex answered that this account has no access, or that the room does not exist.</p>
  {:else if p.status === "error"}
    <p class="muted note">Could not load your personal room. {p.error}</p>
    <button class="btn small" onclick={() => loadPersonalRoom(true)}>Try again</button>
  {:else if p.data}
    <div class="rows">
      <CopyRow label="Link" value={p.data.link} />
      <CopyRow label="SIP address" value={p.data.sipAddress} mono />
      <CopyRow label="Meeting number" value={p.data.meetingNumber} mono />
      <CopyRow label="Host PIN" value={p.data.hostPin} mono secret />
    </div>
    <div class="go">
      <button class="btn primary" onclick={() => startPersonalMeeting(p.data!)} disabled={call.status !== "idle"}><Icon name="video" size={16} /> {callsExternal() ? "Start meeting in Webex" : "Start meeting"}</button>
    </div>
  {/if}
</div>

<style>
  .card { display: flex; flex-direction: column; gap: var(--s3); }
  .rows { display: flex; flex-direction: column; }
  .go { display: flex; }
  .note { margin: 0; }
</style>
