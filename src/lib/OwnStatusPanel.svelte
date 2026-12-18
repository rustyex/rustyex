<script lang="ts">
  import { device, t as tr } from "./i18n.svelte";
  import { app } from "./state/core.svelte";
  import { mine } from "./state/presence.svelte";
  import { clock, oooPhase, ownStatus, saveOutOfOffice, setStatusText } from "./state/ownStatus.svelte";
  import { MAX_REPLY, MAX_STATUS_TEXT, toMs, type OutOfOffice } from "./outOfOffice";
  import { formatWhen } from "./util";
  import Icon from "./Icon.svelte";

  let text = $state(ownStatus.text);
  let draft = $state<OutOfOffice>({ ...ownStatus.ooo });
  let error = $state("");
  const phase = $derived((void clock.now, oooPhase()));
  const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(ownStatus.ooo));

  function saveText(e: Event) {
    e.preventDefault();
    setStatusText(text);
    text = ownStatus.text;
  }

  function saveOoo(e: Event) {
    e.preventDefault();
    error = saveOutOfOffice(ownStatus.ooo.enabled ? draft : { ...draft, enabled: true }) ?? "";
    if (!error) draft = { ...ownStatus.ooo };
  }

  function turnOff() {
    draft = { ...draft, enabled: false };
    error = saveOutOfOffice(draft) ?? "";
  }

  const when = (local: string) => formatWhen(new Date(toMs(local)).toISOString());
</script>

<section class="panel" aria-label={tr("views.status.title")}>
  <h2>{tr("views.status.title")}</h2>
  <p class="muted note">{tr("views.status.note", { device: device() })}</p>

  <form class="row" onsubmit={saveText}>
    <label for="st-text">{tr("views.status.text")}</label>
    <div class="line">
      <input id="st-text" bind:value={text} maxlength={MAX_STATUS_TEXT} placeholder={tr("views.status.textPlaceholder")} autocomplete="off" />
      <button class="btn small" type="submit" disabled={text.trim() === ownStatus.text}>{tr("common.save")}</button>
      {#if ownStatus.text}<button class="btn small" type="button" onclick={() => { text = ""; setStatusText(""); }}>{tr("views.status.clear")}</button>{/if}
    </div>
  </form>

  <form class="ooo" onsubmit={saveOoo}>
    <h3><Icon name="calendar" size={15} /> {tr("views.status.ooo")}</h3>
    {#if phase === "active"}
      <p class="state active" role="status">{tr("views.status.oooActive", { when: when(ownStatus.ooo.end) })}</p>
    {:else if phase === "scheduled"}
      <p class="state" role="status">{tr("views.status.oooScheduled", { start: when(ownStatus.ooo.start), end: when(ownStatus.ooo.end) })}</p>
    {:else if phase === "ended"}
      <p class="state muted" role="status">{tr("views.status.oooEnded", { when: when(ownStatus.ooo.end) })}</p>
    {/if}
    <div class="grid">
      <div class="col"><label for="oo-start">{tr("views.status.start")}</label><input id="oo-start" type="datetime-local" bind:value={draft.start} /></div>
      <div class="col"><label for="oo-end">{tr("views.status.end")}</label><input id="oo-end" type="datetime-local" bind:value={draft.end} /></div>
    </div>
    <label for="oo-msg">{tr("views.status.message")}</label>
    <textarea id="oo-msg" rows="3" bind:value={draft.message} maxlength={MAX_REPLY} placeholder={tr("views.status.messagePlaceholder")}></textarea>
    <label class="check"><input type="checkbox" bind:checked={draft.autoReply} /> {tr("views.status.autoReply")}</label>
    {#if draft.autoReply}<p class="muted note">{tr("views.status.autoReplyNote")}</p>{/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
    <div class="acts">
      {#if ownStatus.ooo.enabled}
        <button class="btn small primary" type="submit" disabled={!dirty}>{tr("views.status.saveChanges")}</button>
        <button class="btn small" type="button" onclick={turnOff}>{tr("views.status.turnOff")}</button>
      {:else}
        <button class="btn small primary" type="submit">{tr("views.status.turnOn")}</button>
      {/if}
    </div>
  </form>
  {#if mine.mode !== "active" && phase === "active"}<p class="muted note">{tr("views.status.availability", { mode: mine.mode === "dnd" ? tr("views.status.dnd") : tr("views.status.away") })}</p>{/if}
</section>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--s3); }
  h2 { margin: 0; font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  h3 { margin: var(--s2) 0 0; font-size: 14px; font-weight: 650; display: flex; align-items: center; gap: var(--s2); }
  label { font-weight: 600; }
  .check { font-weight: 400; display: flex; align-items: flex-start; gap: var(--s2); min-height: 24px; }
  .note { margin: 0; font-size: 12px; }
  .line { display: flex; gap: var(--s2); }
  .line input { flex: 1; min-width: 0; }
  .row, .ooo { display: flex; flex-direction: column; gap: var(--s2); }
  .grid { display: flex; gap: var(--s3); flex-wrap: wrap; }
  .col { display: flex; flex-direction: column; gap: var(--s1); }
  textarea { resize: vertical; }
  .state { margin: 0; padding: var(--s2) var(--s3); border-radius: var(--radius); background: var(--bg-sunken); }
  .state.active { background: var(--accent-soft); color: var(--accent); }
  .err { margin: 0; color: var(--danger); }
  .acts { display: flex; gap: var(--s2); }
</style>
