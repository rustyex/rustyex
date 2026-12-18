// Calls and bridge logic on top of the Webex JS SDK. This file has no import of the SDK.
// The SDK object comes from configureSdk. The bundled build and the run time loader both call it.
// The SDK is Cisco code under Cisco terms. Never copy it into this repo.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { invoke } from "@tauri-apps/api/core";
import { createDeviceOnlyAdapter, probeDeviceAdapter, scrubStoredNamespaces } from "./sdkStorage";
import { hostHub } from "./model";
import type { Backend, CallLayout, HostControls, JoinOptions, JoinResult, Participant, RemoteTile, Session, SessionHooks } from "./model";
import { toCallError } from "./errors";
import { t } from "../i18n.svelte";
import { installHttpShimForTauri } from "../bridge/httpShim";
import { installWsShimForTauri } from "../bridge/wsShim";
import { currentLook, onBackgroundChange, reportBackgroundMissing } from "./background/store.svelte";
import type { BackgroundLook } from "./background/choice";

type Any = any;

const READY_TIMEOUT_MS = 20_000;
/** Kind of the virtual background effect in the Webex SDK. */
const SDK_BG_KIND = "virtual-background-effect";
const CALLER_WAIT_MS = 1500;
/** Layout ids of the SDK remote media manager. */
const LAYOUT_GALLERY = "AllEqual";
const LAYOUT_SPEAKER = "Single";
const LAYOUT_SHARE = "ScreenShareView";
/** Above this number of tiles the gallery asks for 360p pictures. */
const SMALL_TILE_LIMIT = 4;

/**
 * One video per person (multistream) is off by default. Turn it on with
 * localStorage.setItem("rustyex.multistream", "1"). The SDK option names are not verified
 * against a live meeting yet (MTG-11). Without it rustyex shows the one mixed picture.
 */
function multistreamWanted(): boolean {
  try { return localStorage.getItem("rustyex.multistream") === "1"; } catch { return false; }
}
/** A fresh stream with the current output track of a camera stream. A new object makes the video element pick up a changed track. */
function selfView(cam: Any): MediaStream | null {
  const out: MediaStream | undefined = cam?.outputStream;
  const track = out?.getVideoTracks?.()[0];
  return track ? new MediaStream([track]) : out ?? null;
}

/** Opens a camera stream. A device that is gone falls back to the system default. */
async function openCamera(webex: Any, deviceId: string | null): Promise<Any> {
  const helpers = webex.meetings.mediaHelpers;
  const base = { width: 640, height: 480 };
  if (!deviceId) return helpers.createCameraStream(base);
  try {
    return await helpers.createCameraStream({ ...base, deviceId: { exact: deviceId } });
  } catch (e) {
    if ((e as { name?: string })?.name === "NotAllowedError") throw e;
    return helpers.createCameraStream(base);
  }
}

/**
 * Adds, changes or removes the Cisco SDK background effect on a camera stream.
 * Calls and the pre-join preview both use it, so the options match. Throws when the effect fails.
 */
async function setBackgroundEffect(webex: Any, cam: Any, look: BackgroundLook | null): Promise<void> {
  const effect = cam.getEffectByKind?.(SDK_BG_KIND);
  if (!look) {
    if (effect) await cam.disposeEffects();
    return;
  }
  const opts = look.kind === "blur"
    ? { mode: "BLUR" }
    : { mode: "IMAGE", bgImageUrl: new URL(look.url, location.href).href };
  if (effect) { await effect.updateOptions(opts); return; }
  const next = await webex.meetings.createVirtualBackgroundEffect({ mirror: false, ...opts });
  await cam.addEffect(next);
  await next.enable();
}

/**
 * Opens the camera for the pre-join preview with the chosen background effect.
 * show receives the stream to display, now and after each effect change.
 * The returned function stops the effect and the camera.
 */
export async function openPreviewCamera(token: string, deviceId: string | null, show: (s: MediaStream | null) => void): Promise<() => void> {
  const webex = await ensureWebex(token);
  const cam = await openCamera(webex, deviceId);
  let stopped = false;
  let queue: Promise<void> = Promise.resolve();
  const apply = () => {
    // One change at a time. Two effects that load at once make the SDK reject the first.
    queue = queue.then(async () => {
      if (stopped) return;
      try {
        await setBackgroundEffect(webex, cam, currentLook());
      } catch (e) {
        reportBackgroundMissing(e);
      }
      if (!stopped) show(selfView(cam));
    });
  };
  cam.on?.("output-track-change", () => { if (!stopped) show(selfView(cam)); });
  show(selfView(cam));
  apply();
  const off = onBackgroundChange(apply);
  return () => {
    stopped = true;
    off();
    try { cam.stop?.(); } catch { /* the camera is gone already */ }
    cam.getTracks?.().forEach((t: MediaStreamTrack) => t.stop());
    cam.inputStream?.getTracks?.().forEach((t: MediaStreamTrack) => t.stop());
  };
}

class WebexSession implements Session, HostControls {
  hooks: SessionHooks | null = null;
  private mic: Any = null;
  private cam: Any = null;
  private shareVideo: Any = null;
  private shareAudio: Any = null;
  private remoteVideo: MediaStream | null = null;
  private remoteShare: MediaStream | null = null;
  private remoteSharing = false;
  private speakers = new Set<string>();
  private joined = false;
  private ended = false;
  private offs: (() => void)[] = [];
  private multistream = false;
  private layout: CallLayout = "gallery";
  private paneMedia = new WeakSet<object>();
  private panes: Any[] = [];
  private bgQueue: Promise<void> = Promise.resolve();

  constructor(private webex: Any, readonly meeting: Any) {
    this.listen(meeting, "media:ready", (m: Any) => this.onMediaReady(m));
    this.listen(meeting, "media:stopped", (m: Any) => this.onMediaStopped(m));
    this.listen(meeting, "meeting:startedSharingRemote", () => this.setRemoteSharing(true));
    this.listen(meeting, "meeting:stoppedSharingRemote", () => this.setRemoteSharing(false));
    this.listen(meeting, "meeting:stoppedSharingLocal", () => void this.cleanupShare());
    this.listen(meeting, "meeting:self:lobbyWaiting", () => this.hooks?.onStatus("lobby"));
    this.listen(meeting, "meeting:self:guestAdmitted", () => this.refresh());
    this.listen(meeting, "meeting:self:mutedByOthers", () => this.hooks?.onAudioMuted(true));
    this.listen(meeting, "meeting:self:unmutedByOthers", () => this.hooks?.onAudioMuted(false));
    this.listen(meeting, "meeting:receiveReactions", (r: Any) => {
      const type = String(r?.reaction?.type ?? "");
      if (type) this.hooks?.onReaction?.({ senderId: String(r?.sender?.id ?? ""), senderName: String(r?.sender?.name ?? ""), type });
    });
    this.listen(meeting, "meeting:controls:raiseHand:updated", () => this.refresh());
    this.listen(meeting, "media:remoteVideo:layoutChanged", (d: Any) => this.onLayoutChanged(d));
    this.listen(meeting, "media:remoteAudio:created", (g: Any) => this.onRemoteAudioGroup(g));
    this.listen(meeting, "media:activeSpeakerChanged", (p: Any) => {
      this.speakers = new Set<string>(p?.memberIds ?? []);
      this.refresh();
    });
    this.listen(meeting, "meeting:stateChange", (p: Any) => {
      const state = String(p?.payload?.currentState ?? "");
      if (state === "INACTIVE" || state === "LEFT" || state === "ENDED") this.finish();
    });
    this.listen(meeting, "error", (e: unknown) => this.hooks?.onError(toCallError(e, "join")));
    if (meeting.members) this.listen(meeting.members, "members:update", () => this.refresh());
    this.offs.push(onBackgroundChange(() => { if (this.cam) void this.applyBackground(this.cam); }));
  }

  private listen(target: Any, event: string, fn: (...a: any[]) => void) {
    target.on(event, fn);
    this.offs.push(() => { try { target.off(event, fn); } catch { /* ignore */ } });
  }

  /** Called when the meeting ended, for example when the other person hangs up. */
  finish() {
    if (this.ended) return;
    this.ended = true;
    this.releaseLocal();
    this.hooks?.onStatus("ended");
    this.dispose();
  }

  private onMediaReady(m: Any) {
    const stream: MediaStream | null = m?.stream ?? null;
    if (m?.type === "remoteVideo") {
      this.remoteVideo = stream;
      this.emitTiles();
    } else if (m?.type === "remoteAudio") {
      this.hooks?.onRemoteAudio(stream);
    } else if (m?.type === "remoteShare") {
      this.remoteShare = stream;
      this.emitShare();
    }
  }

  private onMediaStopped(m: Any) {
    if (m?.type === "remoteVideo") { this.remoteVideo = null; this.emitTiles(); }
    else if (m?.type === "remoteAudio") this.hooks?.onRemoteAudio(null);
    else if (m?.type === "remoteShare") { this.remoteShare = null; this.emitShare(); }
  }

  private setRemoteSharing(on: boolean) {
    this.remoteSharing = on;
    this.emitShare();
    void this.applyLayout();
  }

  private emitShare() {
    this.hooks?.onRemoteShare(this.remoteSharing ? this.remoteShare : null, this.sharerName());
  }

  private members(): Any[] {
    const map = this.meeting.members?.membersCollection?.members ?? {};
    return Object.values(map);
  }

  private sharerName(): string | null {
    return this.members().find((m: Any) => m.isContentSharing && !m.isSelf)?.name ?? null;
  }

  /** Multistream audio. The SDK sends a few fixed streams. They play as one stream. */
  private onRemoteAudioGroup(group: Any) {
    try {
      const mixed = new MediaStream();
      for (const rm of group?.getRemoteMedia?.() ?? []) {
        const out: MediaStream | undefined = rm?.stream?.outputStream;
        for (const t of out?.getAudioTracks?.() ?? []) mixed.addTrack(t);
      }
      this.hooks?.onRemoteAudio(mixed.getAudioTracks().length ? mixed : null);
    } catch { /* the next event sets the audio again */ }
  }

  /** Multistream video. The SDK gives one remote media object per pane. */
  private onLayoutChanged(data: Any) {
    const panes: Any[] = [];
    for (const group of Object.values(data?.activeSpeakerVideoPanes ?? {}) as Any[]) {
      for (const rm of group?.getRemoteMedia?.() ?? []) panes.push(rm);
    }
    for (const rm of panes) {
      if (this.paneMedia.has(rm)) continue;
      this.paneMedia.add(rm);
      rm.on?.("sourceUpdate", () => this.emitMultiTiles());
    }
    this.panes = panes;
    const shareMedia = data?.screenShareVideo;
    if (shareMedia?.stream?.outputStream) {
      this.remoteShare = shareMedia.stream.outputStream;
      this.emitShare();
    }
    const small = panes.length > SMALL_TILE_LIMIT;
    for (const rm of panes) { try { rm.setSizeHint?.(small ? 640 : 1280, small ? 360 : 720); } catch { /* ignore */ } }
    this.emitMultiTiles();
  }

  private emitMultiTiles() {
    const names = new Map<string, string>();
    for (const m of this.members()) names.set(String(m.id), m.name ?? "Guest");
    const tiles: RemoteTile[] = [];
    for (const rm of this.panes) {
      const memberId = rm.memberId ? String(rm.memberId) : "";
      const live = String(rm.sourceState ?? "") === "live";
      if (!memberId && !live) continue;
      const stream: MediaStream | null = rm.stream?.outputStream ?? null;
      tiles.push({ id: String(rm.id ?? memberId), name: names.get(memberId) ?? "", stream, speaking: this.speakers.has(memberId), videoMuted: !live });
    }
    this.hooks?.onRemoteTiles(tiles);
  }

  private emitTiles() {
    if (this.multistream) return;
    const tiles: RemoteTile[] = this.remoteVideo
      ? [{ id: "remote", name: "", stream: this.remoteVideo, speaking: false, videoMuted: false }]
      : [];
    this.hooks?.onRemoteTiles(tiles);
  }

  /** Reads the member list and reports people and the call state. */
  private refresh() {
    if (!this.joined || this.ended) return;
    const present = this.members().filter((m: Any) => m.isSelf || (m.status === "IN_MEETING" && !m.isInLobby));
    const list: Participant[] = present.map((m: Any) => ({
      id: String(m.id),
      name: m.isSelf ? (m.name ? m.name + " (you)" : "You") : (m.name ?? "Guest"),
      self: !!m.isSelf,
      host: !!m.isHost,
      audioMuted: !!m.isAudioMuted,
      videoMuted: !!m.isVideoMuted,
      speaking: this.speakers.has(String(m.id)),
      handRaised: !!m.isHandRaised,
    }));
    this.hooks?.onParticipants(list);
    if (this.multistream) this.emitMultiTiles();
    const me = this.members().find((m: Any) => m.isSelf);
    this.publishHost(me);
    if (me?.isInLobby) this.hooks?.onStatus("lobby");
    else this.hooks?.onStatus(list.some((p) => !p.self) ? "connected" : "waiting");
    this.emitShare();
  }

  private publishHost(me: Any) {
    const lobby = this.members()
      .filter((m: Any) => !m.isSelf && m.isInLobby)
      .map((m: Any) => ({ id: String(m.id), name: m.name ?? "Guest" }));
    hostHub.publish(this, { host: !!(me?.isHost || me?.isModerator), lobby, galleryAvailable: this.multistream });
  }

  /** Lets people in from the lobby. Only a host or cohost can do this. */
  async admit(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.meeting.admit(ids);
  }

  /** Raises or lowers my hand. Uses Members.raiseOrLowerHand of the SDK. */
  async setHandRaised(raised: boolean): Promise<void> {
    const selfId = this.meeting.members?.selfId;
    if (!selfId) throw new Error("The meeting has no member id for you yet.");
    await this.meeting.members.raiseOrLowerHand(selfId, raised);
  }

  /** Sends a meeting reaction. Uses Meeting.sendReaction of the SDK. */
  async sendReaction(type: string): Promise<void> {
    await this.meeting.sendReaction(type);
  }

  /** Picks the video layout. A remote share always uses the share layout. */
  async setLayout(layout: CallLayout): Promise<void> {
    this.layout = layout;
    await this.applyLayout();
  }

  private async applyLayout() {
    if (!this.multistream) return;
    const id = this.remoteSharing ? LAYOUT_SHARE : this.layout === "gallery" ? LAYOUT_GALLERY : LAYOUT_SPEAKER;
    try { await this.meeting.remoteMediaManager?.setLayout(id); } catch { /* the layout stays as it is */ }
  }

  /** Name of the other person in a 1:1 call, or null while the SDK has none. */
  caller(): string | null {
    return this.members().find((m: Any) => !m.isSelf && m.name)?.name ?? null;
  }

  async join(opts: JoinOptions): Promise<JoinResult> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new TypeError("navigator.mediaDevices is undefined");
    }
    const result: JoinResult = {};
    this.multistream = multistreamWanted();
    if (opts.audio) {
      this.mic = await this.createMic(opts.micDeviceId ?? null);
      this.hooks?.onLocalAudio?.(this.mic?.outputStream ?? null);
    }
    if (opts.video) {
      try {
        this.cam = await this.createCam(opts.cameraDeviceId ?? null);
      } catch (e) {
        result.videoError = toCallError(e, "media");
      }
    }
    if (this.cam) this.showCam(this.cam);
    try {
      await this.meeting.joinWithMedia({
        joinOptions: this.multistream ? { enableMultistream: true } : {},
        mediaOptions: {
          allowMediaInLobby: true,
          audioEnabled: true,
          videoEnabled: true,
          localStreams: { microphone: this.mic ?? undefined, camera: this.cam ?? undefined },
        },
      });
    } catch (e) {
      this.releaseLocal();
      throw e;
    }
    this.joined = true;
    this.refresh();
    void this.logAudioDiagnostics();
    this.hooks?.onStatus(this.members().some((m: Any) => !m.isSelf && m.status === "IN_MEETING") ? "connected" : "waiting");
    return result;
  }

  /** Creates a microphone stream. A device that is gone falls back to the system default. */
  private async createMic(deviceId: string | null): Promise<Any> {
    const helpers = this.webex.meetings.mediaHelpers;
    const base = { echoCancellation: true, noiseSuppression: true };
    if (!deviceId) return helpers.createMicrophoneStream(base);
    try {
      return await helpers.createMicrophoneStream({ ...base, deviceId: { exact: deviceId } });
    } catch (e) {
      if ((e as { name?: string })?.name === "NotAllowedError") throw e;
      return helpers.createMicrophoneStream(base);
    }
  }

  /** Creates a camera stream with the chosen background effect. */
  private async createCam(deviceId: string | null): Promise<Any> {
    const cam = await this.openCam(deviceId);
    await this.applyBackground(cam);
    return cam;
  }

  /**
   * Adds, changes or removes the background effect on a camera stream.
   * The stream then sends the effect output. The SDK replaces the sent track itself.
   */
  private applyBackground(cam: Any): Promise<void> {
    // One change at a time. Two effects that load at once make the SDK reject the first.
    const run = this.bgQueue.then(() => this.applyBackgroundNow(cam));
    this.bgQueue = run;
    return run;
  }

  private async applyBackgroundNow(cam: Any): Promise<void> {
    try {
      await setBackgroundEffect(this.webex, cam, currentLook());
    } catch (e) {
      reportBackgroundMissing(e);
    }
  }

  /** Shows a camera stream in the self view. Follows effect changes and the end of the stream. */
  private showCam(cam: Any) {
    this.hooks?.onLocalVideo(selfView(cam));
    cam.on?.("output-track-change", () => {
      if (this.cam === cam && !cam.userMuted) this.hooks?.onLocalVideo(selfView(cam));
    });
    cam.on?.("stream-ended", () => { if (this.cam === cam) { this.cam = null; this.hooks?.onLocalVideo(null); } });
  }

  /** Opens a camera stream. A device that is gone falls back to the system default. */
  private openCam(deviceId: string | null): Promise<Any> {
    return openCamera(this.webex, deviceId);
  }

  /** Swaps the microphone or camera stream during a call and stops the old stream. */
  async switchDevice(kind: "mic" | "camera", deviceId: string | null): Promise<void> {
    if (kind === "mic") {
      const old = this.mic;
      if (!old) return;
      const next = await this.createMic(deviceId);
      if (old.userMuted) next.setUserMuted?.(true);
      await this.meeting.publishStreams({ microphone: next });
      this.mic = next;
      this.hooks?.onLocalAudio?.(next?.outputStream ?? null);
      try { old.stop?.(); } catch { /* ignore */ }
    } else {
      const old = this.cam;
      if (!old) return;
      const next = await this.createCam(deviceId);
      if (old.userMuted) next.setUserMuted?.(true);
      await this.meeting.publishStreams({ camera: next });
      this.cam = next;
      try { old.stop?.(); } catch { /* ignore */ }
      this.showCam(next);
    }
  }

  /** Logs the microphone track state and input level 4 s after the join. */
  private async logAudioDiagnostics(): Promise<void> {
    await new Promise((r) => setTimeout(r, 4000));
    const info: Record<string, unknown> = { phase: "audio-check" };
    try {
      const out: MediaStream | undefined = this.mic?.outputStream;
      const track = out?.getAudioTracks?.()[0];
      info.micStream = !!this.mic;
      info.track = track ? { readyState: track.readyState, enabled: track.enabled, muted: track.muted, label: track.label, settings: track.getSettings?.() } : null;
      info.userMuted = this.mic?.userMuted ?? null;
      info.meetingAudioMuted = this.meeting?.isAudioMuted?.() ?? this.meeting?.audio?.isLocallyMuted?.() ?? null;
      info.selfMember = (() => { const s = this.members().find((m: Any) => m.isSelf); return s ? { isAudioMuted: s.isAudioMuted, status: s.status } : null; })();
      if (out && track) {
        const ac = new AudioContext();
        const src = ac.createMediaStreamSource(out);
        const an = ac.createAnalyser();
        an.fftSize = 2048;
        src.connect(an);
        const buf = new Float32Array(an.fftSize);
        let peak = 0;
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 100));
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          peak = Math.max(peak, Math.sqrt(sum / buf.length));
        }
        info.inputRmsPeak = Number(peak.toFixed(5));
        info.audioContextState = ac.state;
        void ac.close();
      }
      const pc: RTCPeerConnection | undefined = this.meeting?.mediaProperties?.webrtcMediaConnection?.multistreamConnection?.pc?.pc
        ?? this.meeting?.mediaProperties?.webrtcMediaConnection?.pc?.pc
        ?? this.meeting?.mediaProperties?.peerConnection;
      if (pc?.getStats) {
        const stats = await pc.getStats();
        const outbound: unknown[] = [];
        stats.forEach((s: Any) => { if (s.type === "outbound-rtp") outbound.push({ kind: s.kind, bytesSent: s.bytesSent, packetsSent: s.packetsSent }); });
        info.outbound = outbound;
        info.senders = pc.getSenders().map((s) => ({ kind: s.track?.kind, readyState: s.track?.readyState, enabled: s.track?.enabled }));
      } else {
        info.pc = "not found";
      }
    } catch (e) {
      info.error = String(e);
    }
    invoke("ui_log", { msg: JSON.stringify(info) }).catch(() => {});
  }

  async decline(): Promise<void> {
    this.ended = true;
    try { await this.meeting.decline("DECLINE"); } catch { /* the caller may have hung up */ }
    this.dispose();
  }

  async leave(): Promise<void> {
    this.ended = true;
    try { await this.meeting.leave(); } catch { /* already left */ }
    this.releaseLocal();
    this.dispose();
  }

  async setAudioMuted(muted: boolean): Promise<void> {
    if (!this.mic) throw new Error(t("callx.err.noMic"));
    this.mic.setUserMuted(muted);
  }

  async setVideoOn(on: boolean): Promise<void> {
    if (this.cam) {
      this.cam.setUserMuted(!on);
      // The effect may have changed while the camera was off. Show the current track.
      if (on) this.hooks?.onLocalVideo(selfView(this.cam));
      return;
    }
    if (!on) return;
    this.cam = await this.createCam(null);
    await this.meeting.publishStreams({ camera: this.cam });
    this.showCam(this.cam);
  }

  async startShare(): Promise<void> {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new TypeError("getDisplayMedia is not a function");
    const [video, audio] = await this.webex.meetings.mediaHelpers.createDisplayStreamWithAudio();
    this.shareVideo = video;
    this.shareAudio = audio ?? null;
    video.on?.("stream-ended", () => void this.stopShare());
    await this.meeting.publishStreams({ screenShare: { video, audio: audio ?? undefined } });
    this.hooks?.onShareState(true, video.outputStream ?? null);
  }

  async stopShare(): Promise<void> {
    const streams = [this.shareVideo, this.shareAudio].filter(Boolean);
    if (streams.length) {
      try { await this.meeting.unpublishStreams(streams); } catch { /* already gone */ }
    }
    await this.cleanupShare();
  }

  private async cleanupShare() {
    for (const s of [this.shareVideo, this.shareAudio]) { try { s?.stop?.(); } catch { /* ignore */ } }
    this.shareVideo = null;
    this.shareAudio = null;
    this.hooks?.onShareState(false);
  }

  private releaseLocal() {
    for (const s of [this.mic, this.cam, this.shareVideo, this.shareAudio]) { try { s?.stop?.(); } catch { /* ignore */ } }
    const hadMic = !!this.mic;
    this.mic = this.cam = this.shareVideo = this.shareAudio = null;
    if (hadMic) this.hooks?.onLocalAudio?.(null);
  }

  /** Set by the backend. Runs when the session is done. */
  onDispose: (() => void) | null = null;

  private dispose() {
    hostHub.release(this);
    for (const off of this.offs) off();
    this.offs = [];
    this.onDispose?.();
  }
}

/** Where the SDK comes from. */
export interface SdkSource {
  /** Gives the Webex factory, an object with an init function, or a module with it as default. */
  load(): Promise<Any>;
  /** Gives the SDK localStorage adapter. Without it the core asks a throw-away SDK instance for it. */
  deviceAdapter?(): Any;
}

let source: SdkSource | null = null;
let factoryPromise: Promise<Any> | null = null;

/** Sets the SDK source. The entry modules call this once, before any other function. */
export function configureSdk(next: SdkSource): void {
  source = next;
  factoryPromise = null;
}

/** Gives the factory object. A failed load is tried again on the next call. */
async function loadFactory(): Promise<Any> {
  if (!source) throw new Error("The Webex SDK is not set up");
  factoryPromise ??= source.load();
  try {
    const mod: Any = await factoryPromise;
    const factory: Any = typeof mod?.init === "function" ? mod : mod?.default;
    if (typeof factory?.init !== "function") throw new Error("The Webex SDK has no init function");
    return factory;
  } catch (e) {
    factoryPromise = null;
    throw e;
  }
}

let shared: { webex: Any; token: string } | null = null;

/** Replaces the access token of the shared instance, for example after an OAuth refresh. */
export function updateToken(token: string): void {
  if (!shared || shared.token === token) return;
  shared.token = token;
  try { shared.webex.credentials.set({ supertoken: { access_token: token } }); } catch { /* the next start uses the new token */ }
}

/** The shared SDK instance, or null before the first call to ensureWebex. */
export function currentWebex(): Any | null {
  return shared?.webex ?? null;
}

/** Creates the one SDK instance for calls and the bridge, or returns the running one. */
export async function ensureWebex(token: string): Promise<Any> {
  if (shared) {
    updateToken(token);
    return shared.webex;
  }
  // The webview sends its own Origin, which Webex rejects. The shim must run before the SDK loads.
  await installHttpShimForTauri();
  // The Mercury socket has the same Origin problem. This shim logs it and falls back to Rust.
  await installWsShimForTauri();
  const factory = await loadFactory();
  // Another caller may have started the instance while the factory loaded.
  const started = shared as { webex: Any; token: string } | null;
  if (started) {
    updateToken(token);
    return started.webex;
  }
  scrubStoredNamespaces();
  // Reuse the device across app starts. The SDK default is an ephemeral device (config.device.ephemeral),
  // which it registers anew at every start and which Webex deletes after 30 minutes without a refresh.
  // With ephemeral false the SDK saves the device in its bounded storage. The adapter below keeps only
  // that entry in localStorage. The next start refreshes the saved device with PUT and registers again
  // only on 404. See internal-plugin-device (device.js: refresh, register, @persist) in webex/webex-js-sdk.
  const webex: Any = factory.init({
    credentials: { access_token: token },
    config: {
      logger: { level: "warn" },
      device: { ephemeral: false },
      meetings: { receiveReactions: true },
      storage: { boundedAdapter: createDeviceOnlyAdapter(source?.deviceAdapter?.() ?? probeDeviceAdapter(factory)) },
    },
  });
  shared = { webex, token };
  try {
    if (!webex.meetings) throw new Error("This SDK file has no meeting support. Use umd/webex.min.js of the webex package.");
    if (!webex.ready) {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("The call service did not start in time")), READY_TIMEOUT_MS);
        webex.once("ready", () => { clearTimeout(t); resolve(); });
      });
    }
  } catch (e) {
    shared = null;
    throw e;
  }
  return webex;
}

export async function createBackend(token: string): Promise<Backend> {
  const webex: Any = await ensureWebex(token);
  await webex.meetings.register();

  let incoming: ((s: Session, caller: string | null) => void) | null = null;
  const live = new Set<WebexSession>();
  const track = (meeting: Any) => {
    const s = new WebexSession(webex, meeting);
    live.add(s);
    s.onDispose = () => live.delete(s);
    return s;
  };
  const onAdded = async ({ type, meeting }: Any) => {
    if (type !== "INCOMING" || !incoming) return;
    const session = track(meeting);
    try { await meeting.acknowledge("INCOMING"); } catch { /* the call may be over already */ }
    let caller = session.caller();
    for (let waited = 0; !caller && waited < CALLER_WAIT_MS; waited += 300) {
      await new Promise((r) => setTimeout(r, 300));
      caller = session.caller();
    }
    incoming?.(session, caller);
  };
  webex.meetings.on("meeting:added", onAdded);
  // The SDK removes a meeting when it ends or when everybody left. A 1:1 call ends this way too.
  const onRemoved = ({ meetingId }: Any) => {
    for (const s of live) if (s.meeting.id === meetingId) s.finish();
  };
  webex.meetings.on("meeting:removed", onRemoved);

  return {
    async open(destination: string) {
      const meeting = await webex.meetings.create(destination);
      return track(meeting);
    },
    onIncoming(cb) { incoming = cb; },
    async stop() {
      incoming = null;
      try { webex.meetings.off("meeting:added", onAdded); webex.meetings.off("meeting:removed", onRemoved); } catch { /* ignore */ }
      try { await webex.meetings.unregister(); } catch { /* ignore */ }
      if (shared?.webex === webex) shared = null;
    },
  };
}
