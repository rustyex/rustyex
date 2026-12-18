<script lang="ts">
  // Plays an audio attachment inside the message list. The bytes load on the first click on Play.
  import { tick } from "svelte";
  import { api } from "../api";
  import { t as tr } from "../i18n.svelte";
  import { errText, formatBytes } from "../util";
  import { blobType } from "../viewer/kind";
  import Icon from "../Icon.svelte";
  import Waveform from "./Waveform.svelte";
  import { WAVE_BARS, formatClipTime, peaksFromSamples } from "./clip";

  let { url, name, size, mimeType, ondownload }: {
    url: string;
    name: string;
    size: number | null;
    mimeType: string | null;
    ondownload: () => void;
  } = $props();

  const MAX_BYTES = 50 * 1024 * 1024;

  let src = $state<string | null>(null);
  let audio = $state<HTMLAudioElement>();
  let loading = $state(false);
  let error = $state("");
  let playing = $state(false);
  let current = $state(0);
  let duration = $state(0);
  let peaks = $state<number[]>(new Array(WAVE_BARS).fill(0.3));

  const progress = $derived(duration > 0 ? current / duration : 0);

  $effect(() => {
    const u = url;
    return () => { void u; if (src) URL.revokeObjectURL(src); src = null; };
  });

  async function load(): Promise<boolean> {
    if (src) return true;
    if (size !== null && size > MAX_BYTES) { error = tr("media.audio.tooBig"); return false; }
    loading = true;
    error = "";
    try {
      const buf = await api.fileRead(url, MAX_BYTES);
      src = URL.createObjectURL(new Blob([buf], { type: blobType(name, mimeType) }));
      void decodePeaks(buf);
      return true;
    } catch (e) {
      error = errText(e);
      return false;
    } finally {
      loading = false;
    }
  }

  /** The real waveform needs the decoded samples. A format that the webview cannot decode keeps the flat bars. */
  async function decodePeaks(buf: ArrayBuffer) {
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      peaks = peaksFromSamples(decoded.getChannelData(0));
      if (!duration) duration = decoded.duration;
      void ctx.close().catch(() => {});
    } catch { /* keep the flat bars */ }
  }

  async function toggle() {
    if (!(await load())) return;
    await tick();
    if (!audio) return;
    if (audio.paused) await audio.play().catch((e) => (error = errText(e)));
    else audio.pause();
  }

  function seek(e: MouseEvent) {
    if (!audio || !duration) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration;
  }

  function seekKey(e: KeyboardEvent) {
    if (!audio || !duration) return;
    if (e.key === "ArrowRight") { audio.currentTime = Math.min(duration, audio.currentTime + 5); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { audio.currentTime = Math.max(0, audio.currentTime - 5); e.preventDefault(); }
  }
</script>

<div class="player" role="group" aria-label={tr("media.audio.group", { name })}>
  <button type="button" class="play" onclick={() => void toggle()} disabled={loading} aria-label={playing ? tr("media.audio.pause") : tr("media.audio.play")} title={playing ? tr("media.audio.pause") : tr("media.audio.play")}>
    <Icon name={playing ? "pause" : "play"} size={16} />
  </button>
  <div class="mid">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="track" role="slider" tabindex="0" aria-label={tr("media.audio.position")} aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(current)} onclick={seek} onkeydown={seekKey}>
      <Waveform {peaks} {progress} height={30} />
    </div>
    <span class="meta">
      <span class="t">{formatClipTime(playing || current > 0 ? current : duration)}{#if duration > 0 && (playing || current > 0)} / {formatClipTime(duration)}{/if}</span>
      <span class="n" title={name}>{name}</span>
      {#if size}<span class="s">{formatBytes(size)}</span>{/if}
    </span>
    {#if error}<span class="err" role="alert">{error}</span>{/if}
  </div>
  <button type="button" class="icon-btn sm" onclick={ondownload} aria-label={tr("media.audio.downloadAria", { name })} title={tr("media.audio.download")}><Icon name="download" size={14} /></button>
  {#if src}
    <audio bind:this={audio} {src} preload="auto"
      onplay={() => (playing = true)} onpause={() => (playing = false)} onended={() => { playing = false; current = 0; }}
      ontimeupdate={() => (current = audio?.currentTime ?? 0)}
      onloadedmetadata={() => { if (audio && Number.isFinite(audio.duration)) duration = audio.duration; }}></audio>
  {/if}
</div>

<style>
  .player { display: flex; align-items: center; gap: var(--s3); margin-top: var(--s1); width: min(380px, 100%); padding: var(--s2) var(--s2) var(--s2) var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); }
  .play { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; flex: none; background: var(--accent); color: var(--accent-fg); }
  .play:disabled { opacity: 0.6; }
  .mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .track { display: flex; cursor: pointer; border-radius: var(--radius-sm); }
  .track :global(.wave) { flex: 1; }
  .meta { display: flex; gap: var(--s2); align-items: baseline; font-size: 12px; color: var(--fg-muted); min-width: 0; }
  .t { font-variant-numeric: tabular-nums; flex: none; }
  .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .s { flex: none; }
  .err { font-size: 12px; color: var(--danger); }
</style>
