<script lang="ts">
  import { privacySettings } from "../platform";
  import { onDestroy, onMount } from "svelte";
  import { app } from "../state.svelte";
  import { t as tr } from "../i18n.svelte";
  import Icon from "../Icon.svelte";
  import Waveform from "./Waveform.svelte";
  import { WAVE_BARS, formatClipTime } from "./clip";
  import { startRecording, type ActiveRecording, type RecordedClip } from "./recorder";

  let { ondone, oncancel, onerror }: {
    /** The user stopped the recording. The clip waits as an attachment. */
    ondone: (clip: RecordedClip) => void;
    oncancel: () => void;
    onerror: (message: string) => void;
  } = $props();

  let recording: ActiveRecording | null = null;
  let levels = $state<number[]>(new Array(WAVE_BARS).fill(0));
  let started = $state(0);
  let now = $state(Date.now());
  let ready = $state(false);
  let finishing = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const seconds = $derived(ready ? (now - started) / 1000 : 0);

  function micMessage(e: unknown): string {
    const name = (e as { name?: string })?.name;
    if (name === "NotAllowedError" || name === "SecurityError") return tr("media.voice.noAccess", { where: privacySettings() });
    if (name === "NotFoundError") return tr("media.voice.noMic");
    return e instanceof Error && e.message ? e.message : tr("media.voice.startFailed");
  }

  onMount(() => {
    let gone = false;
    startRecording(
      (level) => { levels = [...levels.slice(1), level]; },
      () => void finish(),
      app.settings.micDeviceId ?? null,
    ).then((r) => {
      if (gone) { r.cancel(); return; }
      recording = r;
      started = Date.now();
      now = started;
      ready = true;
      timer = setInterval(() => (now = Date.now()), 250);
    }).catch((e) => { if (!gone) onerror(micMessage(e)); });
    return () => { gone = true; };
  });

  onDestroy(() => { clearInterval(timer); recording?.cancel(); recording = null; });

  async function finish() {
    const r = recording;
    if (!r || finishing) return;
    finishing = true;
    recording = null;
    clearInterval(timer);
    try { ondone(await r.stop()); }
    catch (e) { onerror(micMessage(e)); }
  }

  function cancel() {
    recording?.cancel();
    recording = null;
    clearInterval(timer);
    oncancel();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="rec" role="group" aria-label={tr("media.voice.group")} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); cancel(); } }}>
  <span class="dot" aria-hidden="true"></span>
  <span class="time" role="timer" aria-label={tr("media.voice.length")}>{formatClipTime(seconds)}</span>
  <Waveform peaks={levels} height={28} live />
  <button type="button" class="icon-btn sm" onclick={cancel} aria-label={tr("media.voice.cancel")} title={tr("media.voice.cancel")}><Icon name="close" size={14} /></button>
  <button type="button" class="btn primary stop" onclick={() => void finish()} disabled={!ready} aria-label={tr("media.voice.stopAria")} title={tr("media.voice.stopTitle")}><span class="sq" aria-hidden="true"></span>{tr("media.voice.stop")}</button>
</div>

<style>
  .rec { display: flex; align-items: center; gap: var(--s3); padding: var(--s2) var(--s3); border-bottom: 1px solid var(--border); }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--danger); flex: none; animation: blink 1.4s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: 0.3; } }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
  .time { font-variant-numeric: tabular-nums; font-weight: 600; min-width: 36px; }
  .rec :global(.wave) { flex: 1; }
  .stop { display: inline-flex; align-items: center; gap: var(--s2); }
  .sq { width: 9px; height: 9px; border-radius: 2px; background: currentColor; }
</style>
