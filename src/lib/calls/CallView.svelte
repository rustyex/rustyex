<script lang="ts">
  import { onMount } from "svelte";
  import { call, canRaiseHand, canReact, closeError, isRinging, leaveCall, retryCall, retryCamera, sendReaction, setMinimized, switchDevice, toggleAudio, toggleHand, toggleShare, toggleVideo } from "./service.svelte";
  import { REACTIONS, handSummary, raisedCount, selfRaised, sortByHand } from "./reactions";
  import { isTauri } from "../api";
  import { app } from "../state.svelte";
  import { splitDevices, type DeviceLists } from "./devices";
  import PreJoin from "./PreJoin.svelte";
  import { openInBrowser } from "./entry";
  import { formatDuration } from "./media";
  import VideoTile from "./VideoTile.svelte";
  import { galleryCols, hostHub, pickMain, type CallLayout } from "./model";
  import Avatar from "../Avatar.svelte";
  import Icon from "../Icon.svelte";
  import BackgroundPicker from "./background/BackgroundPicker.svelte";
  import ConsentDialog from "../transcribe/ConsentDialog.svelte";
  import ModelDownloadPrompt from "../transcribe/ModelDownloadPrompt.svelte";
  import TranscriptPanel from "../transcribe/TranscriptPanel.svelte";
  import { transcription } from "../transcribe/session.svelte";
  import { callTx, closeStep, confirmConsent, modelDownloaded, requestTranscription, stopCallTranscription, toggleCaptions } from "../transcribe/callTranscribe.svelte";
  import CaptionOverlay from "../transcribe/CaptionOverlay.svelte";
  import { t as tr, tn } from "../i18n.svelte";

  let now = $state(Date.now());
  let host = $state(hostHub.state);
  let layout = $state<CallLayout>("gallery");
  let lobbyOpen = $state(false);
  let admitting = $state(false);
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 1000);
    host = hostHub.state;
    const off = hostHub.subscribe(() => { host = hostHub.state; });
    return () => { clearInterval(t); off(); };
  });

  async function admit(ids: string[]) {
    admitting = true;
    try { await hostHub.controls?.admit(ids); }
    catch { call.error = { code: "other", message: tr("calls.admitError") }; call.errorFatal = false; }
    finally { admitting = false; }
  }

  async function chooseLayout(next: CallLayout) {
    layout = next;
    try { await hostHub.controls?.setLayout(next); } catch { /* the picture stays as it is */ }
  }

  // Device menu next to the mute and camera buttons.
  let menu: "mic" | "camera" | "react" | null = $state(null);
  const handUp = $derived(selfRaised(call.participants));
  const hands = $derived(raisedCount(call.participants));
  const people = $derived(sortByHand(call.participants));
  const handLine = $derived(handSummary(call.participants.filter((p) => !p.self)));
  let devices: DeviceLists = $state({ mics: [], cameras: [], speakers: [] });

  async function openMenu(kind: "mic" | "camera") {
    if (menu === kind) { menu = null; return; }
    menu = kind;
    try {
      if (!isTauri) devices = splitDevices((await import("./mock")).fakeDevices());
      else devices = splitDevices(await navigator.mediaDevices.enumerateDevices());
    } catch { devices = { mics: [], cameras: [], speakers: [] }; }
  }

  async function pick(kind: "mic" | "camera" | "speaker", id: string | null) {
    menu = null;
    await switchDevice(kind, id);
  }

  const savedId = (kind: "mic" | "camera" | "speaker") =>
    (kind === "mic" ? app.settings.micDeviceId : kind === "camera" ? app.settings.cameraDeviceId : app.settings.speakerDeviceId) ?? "";

  const cameraNotSent = $derived(call.cameraFailed && !call.videoOn && call.status !== "error");

  let showPeople = $state(typeof window !== "undefined" && window.innerWidth >= 1000);

  const duration = $derived(call.startedAt ? formatDuration((now - call.startedAt) / 1000) : null);
  /** My outgoing direct call rings. The other side pulses until somebody answers. */
  const ringing = $derived(isRinging());
  /** Before anybody else is in the call, my camera fills the stage as a preview. */
  const waitCam = $derived(!!call.localStream && call.videoOn && call.remoteTiles.length === 0 && (call.status === "waiting" || call.status === "connecting"));
  const statusText = $derived(
    call.status === "connecting" ? tr("calls.status.connecting")
    : call.status === "waiting" ? (call.direct ? tr("calls.status.ringing") : tr("calls.status.waitingOthers"))
    : call.status === "lobby" ? tr("calls.status.lobbyWait")
    : call.status === "ending" ? tr("calls.status.leaving")
    : "",
  );
  const tiles = $derived(call.remoteTiles.filter((t) => t.stream || t.name));
  const hasShare = $derived(!!call.remoteShare);
  const selfName = $derived(call.participants.find((p) => p.self)?.name ?? tr("calls.you"));
  const fatal = $derived(call.status === "error" && call.error);
  const retryable = $derived(!!call.error && ["no-device", "device-busy", "denied", "init", "join", "other"].includes(call.error.code));
  const MAX_GALLERY = 9;
  const shown = $derived(tiles.slice(0, MAX_GALLERY));
  const cols = $derived(galleryCols(shown.length));
  // The speaker layout shows the speaker large and the others in a strip. One tile needs no strip.
  const speakerMode = $derived(layout === "speaker" && tiles.length > 1 && !hasShare);
  const mainTile = $derived(speakerMode ? pickMain(tiles) : null);
  const stripTiles = $derived(speakerMode ? tiles.filter((t) => t.id !== mainTile?.id) : []);
  const showLayoutToggle = $derived(host.galleryAvailable || tiles.length > 1);
  const lobbyCount = $derived(host.host ? host.lobby.length : 0);
  const transcribing = $derived(transcription.status !== "idle");
  const txLive = $derived(callTx.panelOpen && transcribing);
  const canTranscribe = $derived(call.status === "connected" || call.status === "waiting");
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") menu = null; }} />

{#if call.prejoin}
  <PreJoin />
{:else}
<section class="call" aria-label={tr("calls.call")}>
  <header>
    <div class="ttl">
      <h1>{call.title}</h1>
      <span class="sub muted">
        {#if duration && call.status !== "error"}<span class="time" aria-label={tr("calls.duration")}>{duration}</span>{/if}
        {#if statusText}{duration ? " · " : ""}{statusText}{/if}
      </span>
    </div>
    <div class="hbtns">
      {#if transcribing}
        <button class="txbadge" class:live={transcription.status === "running"} onclick={() => (callTx.panelOpen = !callTx.panelOpen)} aria-pressed={callTx.panelOpen} title={callTx.panelOpen ? tr("calls.tx.hide") : tr("calls.tx.show")}>
          <span class="txdot" aria-hidden="true"></span>{transcription.status === "loading" ? tr("calls.tx.starting") : transcription.status === "stopping" ? tr("calls.tx.saving") : tr("calls.tx.running")}
        </button>
      {/if}
      {#if showLayoutToggle && !fatal}
        <div class="seg" role="group" aria-label={tr("calls.layout.group")}>
          <button aria-pressed={layout === "speaker"} onclick={() => chooseLayout("speaker")} title={tr("calls.layout.speakerView")}><Icon name="video" size={14} /> {tr("calls.layout.speaker")}</button>
          <button aria-pressed={layout === "gallery"} onclick={() => chooseLayout("gallery")} title={tr("calls.layout.galleryView")}><Icon name="users" size={14} /> {tr("calls.layout.gallery")}</button>
        </div>
      {/if}
      <button class="icon-btn" aria-pressed={showPeople} onclick={() => (showPeople = !showPeople)} aria-label={call.participants.length ? tr("calls.participantsN", { n: call.participants.length }) : tr("calls.participants")} title={tr("calls.participants")}>
        <Icon name="users" size={18} />
        {#if call.participants.length}<span class="count">{call.participants.length}</span>{/if}
        {#if hands}<span class="handdot" aria-hidden="true"></span>{/if}
      </button>
      <button class="icon-btn" onclick={() => setMinimized(true)} aria-label={tr("calls.minimize")} title={tr("calls.minimize")}><Icon name="minimize" size={18} /></button>
    </div>
  </header>

  <div class="body">
    <div class="sr" role="status" aria-live="polite">{handLine}</div>
    <div class="stage">
      {#if cameraNotSent}
        <div class="banner" role="alert">
          <span class="msg"><strong>{tr("calls.camNotSent")}</strong> {call.error?.message ?? tr("calls.camNotSentHint")}</span>
          <button class="btn small" onclick={retryCamera}>{tr("calls.retry")}</button>
          {#if call.fallbackUrl}
            <button class="btn small" onclick={() => openInBrowser(call.fallbackUrl)}><Icon name="external" size={13} /> {tr("calls.openInBrowser")}</button>
          {/if}
          <button class="icon-btn sm" onclick={() => { call.cameraFailed = false; closeError(); }} aria-label={tr("common.dismiss")}><Icon name="close" size={14} /></button>
        </div>
      {:else if call.error && !fatal}
        <div class="banner" role="alert">
          <span class="msg">{call.error.message}</span>
          {#if call.fallbackUrl && ["share-unavailable", "unsupported", "no-media-api"].includes(call.error.code)}
            <button class="btn small" onclick={() => openInBrowser(call.fallbackUrl)}><Icon name="external" size={13} /> {tr("calls.openInBrowser")}</button>
          {/if}
          <button class="icon-btn sm" onclick={closeError} aria-label={tr("common.dismiss")}><Icon name="close" size={14} /></button>
        </div>
      {/if}

      {#if lobbyCount && !fatal}
        <div class="lobby" role="status" aria-live="polite">
          <div class="lrow">
            <Icon name="users" size={16} />
            <span class="lmsg"><strong>{tn("calls.lobby.waiting", lobbyCount)}</strong>{lobbyCount === 1 ? " " + host.lobby[0].name : ""}</span>
            {#if lobbyCount > 1}
              <button class="btn small ghost" aria-expanded={lobbyOpen} onclick={() => (lobbyOpen = !lobbyOpen)}>{lobbyOpen ? tr("menu.hide") : tr("calls.show")}</button>
            {/if}
            <button class="btn small primary" disabled={admitting} onclick={() => admit(host.lobby.map((l) => l.id))}>{lobbyCount === 1 ? tr("calls.admit") : tr("calls.admitAll")}</button>
          </div>
          {#if lobbyOpen && lobbyCount > 1}
            <ul class="llist">
              {#each host.lobby as l (l.id)}
                <li><Avatar name={l.name} id={l.id} size={24} /><span class="n">{l.name}</span><button class="btn small" disabled={admitting} onclick={() => admit([l.id])}>{tr("calls.admit")}</button></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}

      {#if callTx.captions && transcription.status === "running" && !fatal}
        <CaptionOverlay lines={transcription.lines} />
      {/if}

      {#if fatal && call.error}
        <div class="fatal" role="alert">
          <div class="card">
            <h2>{tr("calls.status.error")}</h2>
            <p>{call.error.message}</p>
            {#if call.error.detail}
              <details><summary class="muted">{tr("calls.details")}</summary><pre>{call.error.detail}</pre></details>
            {/if}
            <div class="row">
              {#if retryable}<button class="btn primary" onclick={retryCall}>{tr("calls.tryAgain")}</button>{/if}
              {#if call.fallbackUrl}<button class="btn" onclick={() => openInBrowser(call.fallbackUrl)}><Icon name="external" size={14} /> {tr("calls.openInBrowser")}</button>{/if}
              <button class="btn ghost" onclick={closeError}>{tr("common.close")}</button>
            </div>
          </div>
        </div>
      {:else}
        <div class="media" class:share={hasShare || speakerMode}>
          {#if hasShare}
            <div class="main"><VideoTile stream={call.remoteShare} name="" label={tr("calls.sharerSharing", { name: call.sharerName ?? tr("calls.someone") })} fit="contain" /></div>
          {/if}
          {#if mainTile}
            <div class="main"><VideoTile stream={mainTile.stream} name={mainTile.name} speaking={mainTile.speaking} videoOff={mainTile.videoMuted} /></div>
          {/if}
          <div class="grid" class:strip={speakerMode} style:--cols={hasShare || speakerMode ? 1 : cols}>
            {#each speakerMode ? stripTiles : hasShare ? tiles : shown as t (t.id)}
              <VideoTile stream={t.stream} name={t.name} speaking={t.speaking} videoOff={t.videoMuted} />
            {:else}
              <div class="wait" class:ringing class:cam={waitCam}>
                {#if waitCam}
                  <div class="selfbg" aria-label={tr("calls.yourVideo")}><VideoTile stream={call.localStream} name={selfName} mirror id="me" label="" /></div>
                {/if}
                <div class="callee">
                  <span class="pulse"><Avatar name={call.title} size={88} /></span>
                  <p class="who">{call.title}</p>
                  <p class="muted">{statusText || tr("calls.status.inCall")}</p>
                </div>
              </div>
            {/each}
          </div>
          <div class="floaters" aria-hidden="true">
            {#each call.reactions as r (r.id)}<span class="fl" style:--x="{(r.id * 37) % 60}px"><span class="em">{r.emoji}</span><small>{r.name}</small></span>{/each}
          </div>
          <div class="self" class:hidden={waitCam} aria-label={tr("calls.yourVideo")}>
            <VideoTile stream={call.localStream} name={selfName} muted={call.audioMuted} videoOff={!call.videoOn} mirror id="me" label={tr("calls.you")} />
          </div>
          {#if call.sharing}
            <div class="sharing"><Icon name="screen" size={14} /> {tr("calls.youShareScreen")}</div>
            <div class="sharepreview" aria-label={tr("calls.sharePreview")}>
              {#if call.localShare}
                <VideoTile stream={call.localShare} name="" label={tr("calls.whatYouShare")} fit="contain" />
              {:else}
                <div class="noprev muted">{tr("calls.sharing")}</div>
              {/if}
              <button class="stopshare" onclick={toggleShare}>{tr("calls.stopSharing")}</button>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    {#if txLive && !fatal}
      <aside class="txpanel">
        <TranscriptPanel lines={transcription.lines} status={transcription.status} error={transcription.error || callTx.error} onstop={() => void stopCallTranscription()} />
      </aside>
    {/if}

    {#if showPeople && !fatal && !txLive}
      <aside class="people" aria-label={tr("calls.participants")}>
        <h2>{tr("calls.participants")} <span class="muted">{call.participants.length}</span></h2>
        <ul>
          {#each people as p (p.id)}
            <li class:speaking={p.speaking}>
              <Avatar name={p.name} id={p.id} size={28} />
              <span class="n">{p.name}{#if p.host}<small class="host muted">{tr("calls.host")}</small>{/if}</span>
              {#if p.handRaised}<span class="hand" title={tr("calls.handRaised")} aria-label={tr("calls.handRaised")}><Icon name="hand" size={15} /></span>{/if}
              <span class="st" class:off={p.audioMuted} title={p.audioMuted ? tr("calls.muted") : tr("calls.unmuted")}><Icon name={p.audioMuted ? "mic-off" : "mic"} size={15} /></span>
              <span class="st" class:off={p.videoMuted} title={p.videoMuted ? tr("calls.videoOff") : tr("calls.videoOn")}><Icon name={p.videoMuted ? "video-off" : "video"} size={15} /></span>
            </li>
          {:else}
            <li class="muted none">{tr("calls.nobody")}</li>
          {/each}
        </ul>
      </aside>
    {/if}
  </div>

  <footer class="glass bar">
    {#if menu === "react"}
      <div class="reactmenu" role="menu" aria-label={tr("calls.reactions")}>
        {#each REACTIONS as r (r.type)}
          <button role="menuitem" onclick={() => { menu = null; void sendReaction(r.type); }} aria-label={tr(r.labelKey)} title={tr(r.labelKey)}>{r.emoji}</button>
        {/each}
      </div>
    {:else if menu}
      <div class="devmenu" role="menu" aria-label={tr("calls.devices")}>
        {#if menu === "mic"}
          <div class="sec">{tr("set.mic")}</div>
          <button role="menuitemradio" aria-checked={savedId("mic") === ""} onclick={() => pick("mic", null)}>{tr("calls.systemDefault")}</button>
          {#each devices.mics as d (d.deviceId)}<button role="menuitemradio" aria-checked={savedId("mic") === d.deviceId} onclick={() => pick("mic", d.deviceId)}>{d.label}</button>{/each}
          <div class="sec">{tr("set.speaker")}</div>
          <button role="menuitemradio" aria-checked={savedId("speaker") === ""} onclick={() => pick("speaker", null)}>{tr("calls.systemDefault")}</button>
          {#each devices.speakers as d (d.deviceId)}<button role="menuitemradio" aria-checked={savedId("speaker") === d.deviceId} onclick={() => pick("speaker", d.deviceId)}>{d.label}</button>{/each}
        {:else}
          <div class="sec">{tr("calls.camera")}</div>
          <button role="menuitemradio" aria-checked={savedId("camera") === ""} onclick={() => pick("camera", null)}>{tr("calls.systemDefault")}</button>
          {#each devices.cameras as d (d.deviceId)}<button role="menuitemradio" aria-checked={savedId("camera") === d.deviceId} onclick={() => pick("camera", d.deviceId)}>{d.label}</button>{/each}
          <div class="sec">{tr("calls.background")}</div>
          <div class="bgrow"><BackgroundPicker small /></div>
        {/if}
      </div>
    {/if}
    <div class="grp">
      <button class="ctl" class:off={call.audioMuted} onclick={toggleAudio} disabled={call.status === "error" || call.status === "connecting"} aria-pressed={call.audioMuted} aria-label={call.audioMuted ? tr("menu.unmute") : tr("menu.mute")} title={call.audioMuted ? tr("menu.unmute") : tr("menu.mute")}>
        <Icon name={call.audioMuted ? "mic-off" : "mic"} size={20} />
      </button>
      <button class="chev" onclick={() => openMenu("mic")} aria-haspopup="menu" aria-expanded={menu === "mic"} aria-label={tr("calls.micAndSpeaker")} title={tr("calls.micAndSpeaker")}><Icon name="chevron-down" size={12} /></button>
    </div>
    <div class="grp">
      <button class="ctl" class:off={!call.videoOn} onclick={toggleVideo} disabled={call.status === "error" || call.status === "connecting"} aria-pressed={!call.videoOn} aria-label={call.videoOn ? tr("calls.stopVideo") : tr("calls.startVideo")} title={call.videoOn ? tr("calls.stopVideo") : tr("calls.startVideo")}>
        <Icon name={call.videoOn ? "video" : "video-off"} size={20} />
      </button>
      <button class="chev" onclick={() => openMenu("camera")} aria-haspopup="menu" aria-expanded={menu === "camera"} aria-label={tr("calls.camera")} title={tr("calls.camera")}><Icon name="chevron-down" size={12} /></button>
    </div>
    <button class="ctl" class:on={call.sharing} onclick={toggleShare} disabled={call.status === "error" || call.status === "connecting" || call.status === "lobby"} aria-pressed={call.sharing} aria-label={call.sharing ? tr("calls.stopSharing") : tr("calls.shareScreen")} title={call.sharing ? tr("calls.stopSharing") : tr("calls.shareScreen")}>
      <Icon name="screen" size={20} />
    </button>
    {#if canRaiseHand()}
      <button class="ctl" class:on={handUp} onclick={() => void toggleHand()} disabled={call.status !== "connected" && call.status !== "waiting"} aria-pressed={handUp} aria-label={handUp ? tr("calls.lowerHand") : tr("calls.raiseHand")} title={handUp ? tr("calls.lowerHand") : tr("calls.raiseHand")}>
        <Icon name="hand" size={20} />
      </button>
    {/if}
    {#if canReact()}
      <div class="grp">
        <button class="ctl" onclick={() => (menu = menu === "react" ? null : "react")} disabled={call.status !== "connected" && call.status !== "waiting"} aria-haspopup="menu" aria-expanded={menu === "react"} aria-label={tr("calls.reactions")} title={tr("calls.sendReaction")}>
          <Icon name="smile" size={20} />
        </button>
      </div>
    {/if}
    <button class="ctl" class:on={callTx.captions} onclick={() => void toggleCaptions()} disabled={!callTx.captions && !canTranscribe} aria-pressed={callTx.captions} aria-label={callTx.captions ? tr("calls.captionsOff") : tr("calls.captionsOn")} title={callTx.captions ? tr("calls.captionsOff") : tr("calls.captionsHint")}>
      <Icon name="captions" size={20} />
    </button>
    <button class="ctl" class:on={transcribing} onclick={() => (transcribing ? (callTx.panelOpen = !callTx.panelOpen) : void requestTranscription())} disabled={!transcribing && !canTranscribe} aria-pressed={transcribing} aria-label={transcribing ? tr("calls.tx.toggle") : tr("calls.tx.start")} title={transcribing ? tr("calls.tx.toggle") : tr("calls.tx.startHint")}>
      <Icon name="quote" size={20} />
    </button>
    <button class="ctl leave" onclick={() => (call.status === "error" ? closeError() : leaveCall())} aria-label={tr("calls.leave")} title={tr("calls.leave")}>
      <Icon name="hangup" size={22} />
    </button>
  </footer>
</section>
{/if}

{#if callTx.step === "download" && callTx.model}
  <ModelDownloadPrompt status={callTx.model} onclose={closeStep} ondone={modelDownloaded} />
{:else if callTx.step === "consent"}
  <ConsentDialog onconfirm={() => void confirmConsent()} onclose={closeStep} />
{/if}

<style>
  .call { container-type: inline-size; position: relative; display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg-sunken); color: var(--fg); }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); height: var(--header-h); padding: 0 var(--s3) 0 var(--s5); border-bottom: 1px solid var(--border); background: var(--bg); flex: none; }
  .ttl { min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
  h1 { margin: 0; font-size: 15px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .time { font-variant-numeric: tabular-nums; color: var(--fg); font-weight: 600; }
  .hbtns { display: flex; gap: var(--s1); flex: none; }
  .hbtns .icon-btn { position: relative; }
  .count { position: absolute; top: 0; right: 0; min-width: 15px; height: 15px; padding: 0 3px; border-radius: 8px; background: var(--accent); color: var(--accent-fg); font-size: 11px; font-weight: 700; display: grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; }
  .body { flex: 1; min-height: 0; display: flex; }
  .stage { position: relative; flex: 1; min-width: 0; padding: var(--s3); display: flex; }
  .media { position: relative; flex: 1; min-height: 0; display: flex; gap: var(--s2); }
  .media.share { flex-direction: row; }
  .main { flex: 1 1 70%; min-width: 0; display: flex; }
  .main :global(.tile) { flex: 1; }
  .grid { flex: 1 1 100%; min-width: 0; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: var(--s2); }
  .media.share .grid, .grid.strip { flex: 0 0 200px; grid-template-columns: 1fr; grid-auto-rows: 120px; align-content: start; overflow-y: auto; }
  .wait { position: relative; overflow: hidden; grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; border-radius: var(--radius-lg); background: linear-gradient(160deg, #20242c, #12151a); color: #fff; }
  .callee { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: var(--s2); }
  /* My camera fills the stage while nobody else is in the call. A soft scrim keeps the name readable. */
  .selfbg { position: absolute; inset: 0; display: flex; }
  .selfbg :global(.tile) { flex: 1; border-radius: 0; border: 0; }
  .wait.cam::after { content: ""; position: absolute; inset: 0; background: radial-gradient(circle at center, rgba(8, 9, 12, 0.55), rgba(8, 9, 12, 0.2) 70%); pointer-events: none; }
  .wait.cam .callee { text-shadow: 0 1px 8px rgba(0, 0, 0, 0.5); }
  .pulse { position: relative; display: grid; border-radius: 50%; }
  /* Two rings grow out of the avatar while the call rings. */
  .ringing .pulse::before, .ringing .pulse::after { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--accent) 60%, white); animation: ring-out 2.4s cubic-bezier(0.2, 0.6, 0.3, 1) infinite; pointer-events: none; }
  .ringing .pulse::after { animation-delay: 1.2s; }
  @keyframes ring-out { from { transform: scale(1); opacity: 0.75; } to { transform: scale(1.9); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    .ringing .pulse::before { animation: none; transform: scale(1.25); opacity: 0.5; }
    .ringing .pulse::after { display: none; }
  }
  .self.hidden { display: none; }
  .wait .who { margin: var(--s2) 0 0; font-size: 18px; font-weight: 650; }
  .wait p { margin: 0; }
  .wait .muted { color: #aeb5c2; }
  .self { position: absolute; right: var(--s3); bottom: var(--s3); width: clamp(120px, 18%, 220px); aspect-ratio: 4 / 3; z-index: 2; box-shadow: var(--shadow); border-radius: var(--radius-lg); display: flex; }
  .self :global(.tile) { flex: 1; border-color: rgba(255, 255, 255, 0.25); }
  .sharepreview { position: absolute; left: var(--s3); bottom: var(--s3); width: clamp(160px, 24%, 300px); aspect-ratio: 16 / 9; z-index: 2; display: flex; border-radius: var(--radius-lg); box-shadow: var(--shadow); outline: 2px solid var(--accent); outline-offset: 2px; overflow: hidden; background: #0e1014; }
  .sharepreview :global(.tile) { flex: 1; }
  .noprev { margin: auto; color: #fff; font-size: 12px; }
  .stopshare { position: absolute; top: var(--s2); right: var(--s2); z-index: 3; padding: 3px 10px; border-radius: 999px; background: var(--danger); color: var(--danger-fg); font-size: 12px; font-weight: 650; opacity: 0; transition: opacity 0.15s; }
  .sharepreview:hover .stopshare, .stopshare:focus-visible { opacity: 1; }
  .sharing { position: absolute; left: 50%; top: var(--s2); transform: translateX(-50%); z-index: 3; display: inline-flex; align-items: center; gap: var(--s2); padding: var(--s1) var(--s3); border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-size: 12px; font-weight: 650; }
  .banner { position: absolute; top: var(--s3); left: var(--s3); right: var(--s3); z-index: 5; display: flex; align-items: center; gap: var(--s2); padding: var(--s2) var(--s3); border: 1px solid var(--border-strong); border-left: 3px solid var(--warn); border-radius: var(--radius); background: var(--bg-elev); box-shadow: var(--shadow); }
  .banner .msg { flex: 1; min-width: 0; }
  .fatal { flex: 1; display: grid; place-items: center; }
  .card { max-width: 460px; padding: var(--s6); border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--bg-elev); box-shadow: var(--shadow); }
  .card h2 { margin: 0 0 var(--s2); font-size: 16px; }
  .card p { margin: 0 0 var(--s3); }
  .card pre { margin: var(--s2) 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; color: var(--fg-muted); }
  .card details { margin-bottom: var(--s3); }
  .row { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .people { width: 280px; flex: none; display: flex; flex-direction: column; border-left: 1px solid var(--border); background: var(--bg); }
  .people h2 { margin: 0; padding: var(--s3) var(--s4); font-size: 13px; font-weight: 650; border-bottom: 1px solid var(--border); }
  .people ul { list-style: none; margin: 0; padding: var(--s2); overflow-y: auto; }
  .people li { display: flex; align-items: center; gap: var(--s2); padding: var(--s2); border-radius: var(--radius); }
  .people li.speaking { background: var(--accent-soft); }
  .people .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .host { margin-left: var(--s2); font-size: 12px; }
  .people .none { padding: var(--s3); }
  .st { color: var(--fg-muted); display: inline-flex; }
  .hand { color: var(--warn); display: inline-flex; }
  .handdot { position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
  .reactmenu { position: absolute; bottom: calc(100% + var(--s2)); left: 50%; transform: translateX(-50%); z-index: 20; display: flex; gap: var(--s1); padding: var(--s1); background: var(--glass-sheen), var(--glass-bg-strong); -webkit-backdrop-filter: var(--glass-filter); backdrop-filter: var(--glass-filter); border: 1px solid var(--glass-border); border-radius: var(--radius-glass); box-shadow: inset 0 1px 0 var(--glass-rim-hi), var(--glass-shadow); }
  .reactmenu button { width: 40px; height: 40px; border-radius: var(--radius); font-size: 22px; line-height: 1; }
  .reactmenu button:hover { background: var(--bg-hover); }
  .floaters { position: absolute; left: var(--s4); bottom: var(--s4); z-index: 3; width: 120px; height: 60%; pointer-events: none; overflow: hidden; }
  .fl { position: absolute; bottom: 0; left: var(--x); display: flex; flex-direction: column; align-items: center; animation: rise 4s ease-out forwards; }
  .fl .em { font-size: 34px; line-height: 1; }
  .fl small { font-size: 12px; color: #fff; background: rgba(0, 0, 0, 0.5); padding: 0 6px; border-radius: 999px; }
  @keyframes rise { 0% { transform: translateY(0); opacity: 0; } 10% { opacity: 1; } 100% { transform: translateY(-200px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .fl { animation: none; } }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .st.off { color: var(--danger); }
  footer { display: flex; justify-content: center; align-items: center; gap: var(--s3); padding: var(--s3); border-top: 1px solid var(--border); flex: none; }
  .ctl { width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; border: 1px solid var(--glass-border); background: var(--glass-sheen), color-mix(in srgb, var(--bg-elev) var(--glass-a), transparent); box-shadow: inset 0 1px 0 var(--glass-rim-hi), inset 0 0 14px var(--glass-glow), 0 4px 12px light-dark(rgba(60, 32, 12, 0.14), rgba(0, 0, 0, 0.4)); -webkit-backdrop-filter: var(--glass-filter); backdrop-filter: var(--glass-filter); color: var(--fg); transition: background 0.15s, transform 0.12s; }
  .ctl:hover:not(:disabled) { background: var(--glass-sheen), var(--bg-hover); }
  .ctl:active:not(:disabled) { transform: scale(0.95); }
  .ctl:disabled { opacity: 0.45; cursor: default; }
  .ctl.off { background: var(--danger); border-color: var(--danger); color: var(--danger-fg); }
  .ctl.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .ctl.leave { width: 64px; border-radius: 24px; background: var(--danger); border-color: var(--danger); color: var(--danger-fg); }
  .ctl.leave:hover { filter: brightness(1.1); background: var(--danger); }
  footer { position: relative; }
  .grp { position: relative; display: inline-flex; align-items: center; }
  .chev { position: absolute; right: -6px; bottom: -2px; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; border: 1px solid var(--border-strong); background: var(--bg-elev); color: var(--fg); }
  .chev:hover { background: var(--bg-hover); }
  .devmenu { position: absolute; bottom: calc(100% + var(--s2)); left: 50%; transform: translateX(-50%); z-index: 20; min-width: 260px; max-width: min(380px, 90%); padding: var(--s1); display: flex; flex-direction: column; background: var(--bg-elev); border: 1px solid var(--border-strong); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
  .devmenu .sec { padding: var(--s2) var(--s3) var(--s1); font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--fg-muted); }
  .devmenu button { text-align: left; padding: var(--s2) var(--s3); border-radius: var(--radius-sm); color: var(--fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .devmenu button:hover { background: var(--bg-hover); }
  .devmenu button[aria-checked="true"] { font-weight: 650; color: var(--accent); }
  .devmenu .bgrow { padding: 0 var(--s2) var(--s2); }
  .seg { display: inline-flex; padding: 2px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-sunken); }
  .seg button { display: inline-flex; align-items: center; gap: var(--s1); padding: 3px var(--s2); border-radius: var(--radius-sm); font-size: 12px; font-weight: 600; color: var(--fg-muted); }
  .seg button:hover { color: var(--fg); }
  .seg button[aria-pressed="true"] { background: var(--bg-elev); color: var(--fg); box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.12)); }
  .hbtns { align-items: center; }
  .stage { flex-direction: column; gap: var(--s2); }
  .lobby { flex: none; z-index: 4; display: flex; flex-direction: column; gap: var(--s2); padding: var(--s2) var(--s3); border: 1px solid var(--border-strong); border-left: 3px solid var(--accent); border-radius: var(--radius); background: var(--bg-elev); box-shadow: var(--shadow); }
  .lrow { display: flex; align-items: center; gap: var(--s2); }
  .lmsg { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .llist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); max-height: 160px; overflow-y: auto; }
  .llist li { display: flex; align-items: center; gap: var(--s2); }
  .llist .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .txpanel { width: 320px; flex: none; display: flex; min-height: 0; }
  .txbadge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 650; color: var(--fg-muted); background: var(--bg-hover); }
  .txbadge.live { color: color-mix(in srgb, var(--danger) 80%, var(--fg)); background: color-mix(in srgb, var(--danger) 12%, transparent); }
  .txbadge[aria-pressed="true"] { outline: 1px solid currentColor; }
  .txdot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .txbadge.live .txdot { animation: pulse 1.6s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: 0.35; } }
  @media (prefers-reduced-motion: reduce) { .txbadge.live .txdot { animation: none; } }
  @container (max-width: 700px) { .people { display: none; } .txpanel { width: 260px; } }
</style>
