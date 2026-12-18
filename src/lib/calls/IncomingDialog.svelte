<script lang="ts">
  import { onMount } from "svelte";
  import { isTauri } from "../api";
  import { acceptIncoming, call, declineIncoming, demoMeetingToast, dismissMeetingToast, joinMeetingToast, meetingToasts } from "./service.svelte";
  import Avatar from "../Avatar.svelte";
  import Icon from "../Icon.svelte";
  import { t as tr } from "../i18n.svelte";

  // The meeting toast sits above the composer so it never covers the text field or the send button.
  let toastBottom = $state(96);
  function placeToasts() {
    // The thread panel has a composer too. The toast clears the tallest one.
    const tops = [...document.querySelectorAll<HTMLElement>(".composer")].map((c) => window.innerHeight - c.getBoundingClientRect().top + 12);
    toastBottom = tops.length ? Math.max(16, Math.round(Math.max(...tops))) : 96;
  }
  $effect(() => {
    if (meetingToasts.list.length === 0) return;
    placeToasts();
    const t = setInterval(placeToasts, 400);
    window.addEventListener("resize", placeToasts);
    return () => { clearInterval(t); window.removeEventListener("resize", placeToasts); };
  });

  // Demo mode. ?demo&meetingToast=1 shows the toast for a meeting that started in a space.
  onMount(() => {
    if (isTauri || !new URLSearchParams(location.search).has("meetingToast")) return;
    const t = setTimeout(() => void demoMeetingToast(), 600);
    return () => clearTimeout(t);
  });
</script>

{#if meetingToasts.list.length}
  <div class="mtoasts" role="region" aria-label={tr("calls.in.region")} style:bottom="{toastBottom}px">
    {#each meetingToasts.list as t (t.id)}
      <div class="glass mt" role="alert">
        <div class="mwho">
          <Avatar name={t.space} id={t.id} size={40} />
          <div class="mtxt">
            <strong title={t.space}>{t.space}</strong>
            <span class="muted">{t.startedBy ? tr("calls.in.startedBy", { name: t.startedBy }) : tr("calls.in.started")}</span>
          </div>
        </div>
        <div class="mbtns">
          <button class="btn primary" onclick={() => joinMeetingToast(t.id)} disabled={call.status !== "idle"} title={call.status !== "idle" ? tr("calls.in.leaveFirst") : tr("calls.in.joinIn")}><Icon name="video" size={15} /> {tr("top.join")}</button>
          <button class="btn ghost" onclick={() => dismissMeetingToast(t.id)}>{tr("common.dismiss")}</button>
        </div>
      </div>
    {/each}
  </div>
{/if}

{#if call.incoming}
  <div class="glass ring" role="alertdialog" aria-label={tr("calls.in.label", { name: call.incoming.callerName })}>
    <div class="who">
      <span class="pulse"><Avatar name={call.incoming.callerName} size={48} /></span>
      <div class="t">
        <strong>{call.incoming.callerName}</strong>
        <span class="muted">{tr("calls.in.incoming")}</span>
      </div>
    </div>
    <div class="btns">
      <button class="btn primary" onclick={() => acceptIncoming(true)}><Icon name="video" size={15} /> {tr("calls.in.acceptVideo")}</button>
      <button class="btn" onclick={() => acceptIncoming(false)}><Icon name="phone" size={15} /> {tr("calls.in.acceptAudio")}</button>
      <button class="btn danger" onclick={declineIncoming}><Icon name="hangup" size={15} /> {tr("calls.in.decline")}</button>
    </div>
  </div>
{/if}

<style>
  .ring { position: fixed; top: calc(var(--header-h) + var(--s3)); right: var(--s4); z-index: 95; width: 340px; max-width: calc(100vw - 32px); padding: var(--s4); display: flex; flex-direction: column; gap: var(--s3); border: 1px solid var(--border-strong); border-radius: var(--radius-glass-lg); animation: pop 0.14s ease-out; }
  .who { display: flex; align-items: center; gap: var(--s3); }
  .t { display: flex; flex-direction: column; min-width: 0; }
  .t strong { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pulse { display: inline-flex; border-radius: 50%; animation: ringpulse 1.4s ease-out infinite; }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
  @keyframes ringpulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 60%, transparent); } 100% { box-shadow: 0 0 0 14px transparent; } }
  .mtoasts { position: fixed; right: var(--s4); bottom: 96px; z-index: 94; display: flex; flex-direction: column; gap: var(--s2); width: 340px; max-width: calc(100vw - 32px); }
  .mt { display: flex; flex-direction: column; gap: var(--s3); padding: var(--s3) var(--s4); border: 1px solid var(--border-strong); border-radius: var(--radius-glass-lg); animation: pop 0.14s ease-out; }
  .mwho { display: flex; align-items: center; gap: var(--s3); min-width: 0; }
  .mtxt { display: flex; flex-direction: column; min-width: 0; }
  .mtxt strong { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mtxt .muted { font-size: 12px; }
  .mbtns { display: flex; gap: var(--s2); justify-content: flex-end; }
  .btns { display: flex; flex-direction: column; gap: var(--s2); }
  .btns .btn { justify-content: center; }
</style>
