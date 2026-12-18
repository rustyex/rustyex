<script lang="ts">
  import { onMount } from "svelte";
  import { toggleShare, call, leaveCall, setMinimized, toggleAudio, toggleVideo } from "./service.svelte";
  import { formatDuration } from "./media";
  import Icon from "../Icon.svelte";
  import { transcription } from "../transcribe/session.svelte";
  import { t as tr } from "../i18n.svelte";

  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(t);
  });
  const duration = $derived(call.startedAt ? formatDuration((now - call.startedAt) / 1000) : "");
  const label = $derived(
    call.status === "error" ? tr("calls.status.error")
    : call.prejoin ? tr("calls.status.devices")
    : call.status === "connecting" ? tr("calls.status.connecting")
    : call.status === "lobby" ? tr("calls.status.lobby")
    : call.status === "waiting" ? (call.direct ? tr("calls.status.ringing") : tr("calls.status.waiting"))
    : duration,
  );
</script>

<div class="bar" role="region" aria-label={tr("calls.bar.region")}>
  <span class="dot" class:live={call.status === "connected"} aria-hidden="true"></span>
  <button class="info" onclick={() => setMinimized(false)} title={tr("calls.returnToCall")}>
    <span class="t">{call.title}</span>
    <span class="s">{label}</span>
  </button>
  {#if transcription.status !== "idle"}
    <button class="txchip" onclick={() => setMinimized(false)} title={tr("calls.returnToTranscript")}><span class="txdot" aria-hidden="true"></span>{transcription.status === "running" ? tr("calls.tx.running") : transcription.status === "loading" ? tr("calls.tx.starting") : tr("calls.tx.saving")}</button>
  {/if}
  {#if call.sharing}
    <button class="sharechip" onclick={toggleShare} title={tr("calls.stopSharingScreen")}><Icon name="screen" size={14} /> {tr("calls.sharingStop")}</button>
  {/if}
  <button class="b" class:off={call.audioMuted} onclick={toggleAudio} aria-pressed={call.audioMuted} aria-label={call.audioMuted ? tr("menu.unmute") : tr("menu.mute")} title={call.audioMuted ? tr("menu.unmute") : tr("menu.mute")}>
    <Icon name={call.audioMuted ? "mic-off" : "mic"} size={16} />
  </button>
  <button class="b" class:off={!call.videoOn} onclick={toggleVideo} aria-pressed={!call.videoOn} aria-label={call.videoOn ? tr("calls.stopVideo") : tr("calls.startVideo")} title={call.videoOn ? tr("calls.stopVideo") : tr("calls.startVideo")}>
    <Icon name={call.videoOn ? "video" : "video-off"} size={16} />
  </button>
  <button class="b" onclick={() => setMinimized(false)} aria-label={tr("calls.returnToCall")} title={tr("calls.returnToCall")}><Icon name="maximize" size={16} /></button>
  <button class="b leave" onclick={leaveCall} aria-label={tr("calls.leave")} title={tr("calls.leave")}><Icon name="hangup" size={16} /></button>
</div>

<style>
  .sharechip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: var(--danger); color: var(--danger-fg); font-size: 12px; font-weight: 650; flex: none; }
  .txchip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: rgba(0, 0, 0, 0.3); color: #fff; font-size: 12px; font-weight: 650; flex: none; }
  .txdot { width: 7px; height: 7px; border-radius: 50%; background: #ff6b6b; animation: pulse 1.6s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .txdot, .dot.live { animation: none; } }
  .bar { display: flex; align-items: center; gap: var(--s2); height: 40px; padding: 0 var(--s3); background: var(--ok); color: #fff; flex: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: rgba(255, 255, 255, 0.55); flex: none; }
  .dot.live { background: #fff; animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  .info { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: var(--s3); text-align: left; color: inherit; }
  .t { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .s { font-size: 12px; opacity: 0.9; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .b { width: 30px; height: 30px; border-radius: var(--radius-sm); display: grid; place-items: center; color: #fff; background: rgba(255, 255, 255, 0.16); }
  .b:hover { background: rgba(255, 255, 255, 0.3); }
  .b.off { background: rgba(0, 0, 0, 0.35); }
  .b.leave { background: var(--danger); color: var(--danger-fg); }
</style>
