<script lang="ts">
  import { onMount } from "svelte";
  import { api, isTauri } from "../api";
  import { app, notify } from "../state.svelte";
  import { openSettings } from "../settingsTabs.svelte";
  import { isMac, privacySettings } from "../platform";
  import { call, cancelPreJoin, confirmPreJoin } from "./service.svelte";
  import { openInBrowser } from "./entry";
  import { meterLevel, needsPermission, resolveDevice, splitDevices, type DeviceLists } from "./devices";
  import { stream } from "./media";
  import Icon from "../Icon.svelte";
  import BackgroundPicker from "./background/BackgroundPicker.svelte";
  import { sdkAvailable } from "./availability";

  const SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Camera";

  let lists: DeviceLists = $state({ mics: [], cameras: [], speakers: [] });
  let micId = $state("");
  let camId = $state("");
  let spkId = $state("");
  let level = $state(0);
  let preview: MediaStream | null = $state(null);
  let denied = $state(false);
  let problem = $state("");
  let silent = $state(false);
  let toneOn = $state(false);
  let ready = $state(false);

  const sinkSupported = typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  const wantsVideo = call.wantsVideo;

  let micStream: MediaStream | null = null;
  let micCtx: AudioContext | null = null;
  let raf = 0;
  let micRun = 0;
  let camRun = 0;
  let peak = 0;
  let silentTimer: ReturnType<typeof setTimeout> | undefined;
  let rawCam: MediaStream | null = null;
  let stopSdkCam: (() => void) | null = null;
  /** The SDK effect needs the SDK build. Without it the preview has no background. */
  const effectsAvailable = $derived(isTauri && sdkAvailable());

  const stopTracks = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

  function errorName(e: unknown): string {
    return e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  }

  function showError(e: unknown, what: string) {
    const name = errorName(e);
    if (/NotAllowed|PermissionDenied|Security/i.test(name)) {
      denied = true;
      problem = "rustyex has no access to the " + what + ".";
    } else if (/NotFound|Overconstrained/i.test(name)) {
      problem = "The selected " + what + " was not found.";
    } else if (/NotReadable|TrackStart|Abort/i.test(name)) {
      problem = "The " + what + " is in use by another app.";
    } else {
      problem = "The " + what + " did not start.";
    }
  }

  async function loadDevices() {
    if (!isTauri) {
      const m = await import("./mock");
      lists = splitDevices(m.fakeDevices());
      return;
    }
    if (!navigator.mediaDevices?.enumerateDevices) { problem = "This window cannot list devices."; return; }
    let all = await navigator.mediaDevices.enumerateDevices();
    if (needsPermission(all.filter((d) => d.kind !== "audiooutput"))) {
      // Labels are empty until the first permission grant.
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantsVideo });
        stopTracks(s);
      } catch (e) {
        showError(e, "microphone or camera");
      }
      all = await navigator.mediaDevices.enumerateDevices();
    }
    lists = splitDevices(all);
  }

  function pickSaved() {
    const mic = resolveDevice(app.settings.micDeviceId, lists.mics);
    const cam = resolveDevice(app.settings.cameraDeviceId, lists.cameras);
    const spk = resolveDevice(app.settings.speakerDeviceId, lists.speakers);
    micId = mic.id ?? "";
    camId = cam.id ?? "";
    spkId = spk.id ?? "";
    const gone = [mic.missing && "microphone", cam.missing && "camera", spk.missing && "speaker"].filter(Boolean);
    if (gone.length) notify("Your saved " + gone.join(" and ") + " is not connected. rustyex uses the default.");
  }

  function stopMic() {
    micRun += 1;
    cancelAnimationFrame(raf);
    clearTimeout(silentTimer);
    stopTracks(micStream);
    micStream = null;
    void micCtx?.close().catch(() => {});
    micCtx = null;
    level = 0;
  }

  async function startMic() {
    stopMic();
    const run = micRun;
    peak = 0;
    silent = false;
    if (!isTauri) {
      const m = await import("./mock");
      const t0 = performance.now();
      const tick = () => { level = meterLevel(m.fakeLevel(performance.now() - t0) * 0.1); raf = requestAnimationFrame(tick); };
      tick();
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: micId ? { exact: micId } : undefined, echoCancellation: true, noiseSuppression: true },
      });
      if (run !== micRun) { stopTracks(s); return; }
      micStream = s;
      const ctx = new AudioContext();
      micCtx = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      const tick = () => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        peak = Math.max(peak, rms);
        level = level * 0.6 + meterLevel(rms) * 0.4;
        raf = requestAnimationFrame(tick);
      };
      tick();
      silentTimer = setTimeout(() => { silent = peak < 0.003; }, 4000);
      problem = "";
    } catch (e) {
      showError(e, "microphone");
    }
  }

  function stopCam() {
    camRun += 1;
    stopSdkCam?.();
    stopSdkCam = null;
    stopTracks(rawCam);
    rawCam = null;
    preview = null;
  }

  /** Shows a plain camera stream. */
  function showCam(s: MediaStream) {
    rawCam = s;
    preview = s;
  }

  /** Opens the camera through the SDK with the chosen background. Changes in the picker apply at once. */
  async function startSdkCam(run: number) {
    const sdk = await import("virtual:rustyex-sdk");
    const token = await api.accessToken();
    const stop = await sdk.openPreviewCamera(token, camId || null, (out) => { if (run === camRun) preview = out; });
    if (run !== camRun) { stop(); return; }
    stopSdkCam = stop;
  }

  async function startCam() {
    stopCam();
    const run = camRun;
    if (!isTauri) {
      const m = await import("./mock");
      if (run !== camRun) return;
      showCam(m.fakeCameraStream());
      return;
    }
    try {
      if (effectsAvailable) { await startSdkCam(run); return; }
      const s = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: camId ? { exact: camId } : undefined, width: 640, height: 480 },
      });
      if (run !== camRun) { stopTracks(s); return; }
      showCam(s);
    } catch (e) {
      showError(e, "camera");
    }
  }

  async function playTone() {
    if (toneOn) return;
    toneOn = true;
    const ctx = new AudioContext();
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const dest = ctx.createMediaStreamDestination();
      osc.frequency.value = 523.25;
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(dest);
      const el = new Audio() as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      el.srcObject = dest.stream;
      if (spkId && el.setSinkId) await el.setSinkId(spkId).catch(() => {});
      await el.play();
      const t = ctx.currentTime;
      for (const [start, freq] of [[0, 523.25], [0.45, 659.25]] as const) {
        osc.frequency.setValueAtTime(freq, t + start);
        gain.gain.setValueAtTime(0, t + start);
        gain.gain.linearRampToValueAtTime(0.25, t + start + 0.03);
        gain.gain.linearRampToValueAtTime(0, t + start + 0.38);
      }
      osc.start();
      osc.stop(t + 0.9);
      await new Promise((r) => setTimeout(r, 1000));
      el.srcObject = null;
    } catch {
      notify("The test tone did not play.");
    } finally {
      void ctx.close().catch(() => {});
      toneOn = false;
    }
  }

  function release() {
    stopMic();
    stopCam();
  }

  async function join(video: boolean) {
    release();
    // Give the system a moment to free the camera before the SDK opens it.
    await new Promise((r) => setTimeout(r, 120));
    await confirmPreJoin({ video, micDeviceId: micId || null, cameraDeviceId: camId || null, speakerDeviceId: spkId || null });
  }

  function cancel() {
    release();
    cancelPreJoin();
  }

  async function openPrivacy() {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(SETTINGS_URL);
    } catch {
      notify(isMac ? "Open System Settings, then Privacy & Security, then Camera and Microphone." : "Allow the camera and microphone in " + privacySettings() + ".");
    }
  }

  async function refresh() {
    await loadDevices();
    // Keep the choice while the device is present. Otherwise use the default.
    if (micId && !lists.mics.some((d) => d.deviceId === micId)) { micId = ""; void startMic(); }
    if (camId && !lists.cameras.some((d) => d.deviceId === camId)) { camId = ""; if (wantsVideo) void startCam(); }
    if (spkId && !lists.speakers.some((d) => d.deviceId === spkId)) spkId = "";
  }

  onMount(() => {
    void (async () => {
      await loadDevices();
      pickSaved();
      ready = true;
      await startMic();
      if (wantsVideo) await startCam();
    })();
    const onChange = () => void refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", onChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.("devicechange", onChange);
      release();
    };
  });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") cancel(); }} />

<section class="pre" aria-label="Join {call.title}">
  <div class="card">
    <header>
      <h1>{call.title}</h1>
      <p class="muted">Check your camera and microphone before you join.</p>
    </header>

    <div class="cols">
      <div class="view">
        <div class="cam" class:off={!preview}>
          {#if preview}
            <video use:stream={preview} autoplay playsinline muted></video>
          {:else}
            <div class="nocam">
              <Icon name="video-off" size={28} />
              <span>{wantsVideo ? "No camera preview" : "Camera is off"}</span>
              {#if !wantsVideo}<button class="btn small" onclick={startCam}>Show preview</button>{/if}
            </div>
          {/if}
        </div>
        {#if effectsAvailable}
          <div class="bg">
            <span class="lbl">Background</span>
            <BackgroundPicker small />
          </div>
        {/if}
      </div>

      <div class="form">
        <label>
          <span class="lbl">Microphone</span>
          <select bind:value={micId} onchange={startMic} disabled={!ready}>
            <option value="">System default</option>
            {#each lists.mics as d (d.deviceId)}<option value={d.deviceId}>{d.label}</option>{/each}
          </select>
        </label>
        <div class="meterbox">
          <div class="meter" role="meter" aria-label="Microphone level" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(level * 100)}>
            <span class="fill" style:width="{Math.round(level * 100)}%"></span>
          </div>
          <button class="link" type="button" onclick={() => openSettings(app, "av")}>Change in Settings</button>
          <span class="hint muted">{silent ? "No sound heard. A closed laptop lid turns off the built-in microphone. " + (isMac ? "Choose another input in System Settings, Sound, Input. rustyex uses the macOS default input." : "Choose another input in the sound settings of the system. rustyex uses the default input.") : "Speak. The bar moves when the microphone hears you."}</span>
        </div>

        <label>
          <span class="lbl">Camera</span>
          <select bind:value={camId} onchange={startCam} disabled={!ready}>
            <option value="">System default</option>
            {#each lists.cameras as d (d.deviceId)}<option value={d.deviceId}>{d.label}</option>{/each}
          </select>
        </label>

        <label>
          <span class="lbl">Speaker</span>
          <select bind:value={spkId} disabled={!ready || !sinkSupported && isTauri}>
            <option value="">System default</option>
            {#each lists.speakers as d (d.deviceId)}<option value={d.deviceId}>{d.label}</option>{/each}
          </select>
        </label>
        <div class="tone">
          <button class="btn small" onclick={playTone} disabled={toneOn}>{toneOn ? "Playing..." : "Play test tone"}</button>
          {#if !sinkSupported && isTauri}<span class="hint muted">This window plays sound on the system output.</span>{/if}
        </div>

        {#if problem}
          <div class="problem" role="alert">
            <span>{problem}</span>
            {#if denied && isMac}<button class="btn small" onclick={openPrivacy}>Open System Settings</button>{/if}
          </div>
        {/if}
      </div>
    </div>

    <footer>
      <button class="btn primary" onclick={() => join(true)}><Icon name="video" size={15} /> Join with video</button>
      <button class="btn" onclick={() => join(false)}><Icon name="phone" size={15} /> Join with audio only</button>
      {#if call.fallbackUrl}
        <button class="btn ghost" onclick={() => openInBrowser(call.fallbackUrl)}><Icon name="external" size={14} /> Open in browser</button>
      {/if}
      <span class="sp"></span>
      <button class="btn ghost" onclick={cancel}>Cancel</button>
    </footer>
  </div>
</section>

<style>
  .pre { height: 100%; display: grid; place-items: center; padding: var(--s4); background: var(--bg-sunken); overflow: auto; }
  .card { width: min(760px, 100%); display: flex; flex-direction: column; gap: var(--s4); padding: var(--s5); background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius-lg); box-shadow: var(--shadow); }
  h1 { margin: 0; font-size: 18px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  header p { margin: var(--s1) 0 0; }
  .cols { display: flex; gap: var(--s5); flex-wrap: wrap; }
  .view { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: var(--s3); }
  .bg { display: flex; flex-direction: column; gap: var(--s1); }
  .cam { position: relative; aspect-ratio: 16 / 10; border-radius: var(--radius-lg); overflow: hidden; background: #0e1014; }
  .cam video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
  .nocam { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s2); color: #aeb5c2; font-size: 13px; background: linear-gradient(160deg, #20242c, #12151a); }
  .form { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: var(--s3); }
  label { display: flex; flex-direction: column; gap: var(--s1); }
  .lbl { font-size: 12px; font-weight: 650; color: var(--fg-muted, var(--fg)); }
  select { width: 100%; padding: var(--s2) var(--s3); border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--bg); color: var(--fg); font: inherit; }
  .meterbox { display: flex; flex-direction: column; gap: var(--s1); }
  .meter { height: 8px; border-radius: 4px; background: var(--bg-sunken); border: 1px solid var(--border); overflow: hidden; }
  .fill { display: block; height: 100%; background: var(--ok); transition: width 0.06s linear; }
  .hint { font-size: 12px; }
  .link { align-self: flex-start; padding: 0; border: 0; background: none; color: var(--accent); font-size: 12px; cursor: pointer; }
  .link:hover { text-decoration: underline; }
  .tone { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
  .problem { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; padding: var(--s2) var(--s3); border: 1px solid var(--border-strong); border-left: 3px solid var(--warn); border-radius: var(--radius); background: var(--bg); font-size: 13px; }
  footer { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .sp { flex: 1; }
</style>
