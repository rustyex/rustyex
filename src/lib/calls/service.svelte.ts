// Call service. It owns the call state and talks to a Backend.
// The Webex SDK loads on the first call or on login when in-app calls are on.
// In a plain browser (demo mode) the mock backend runs and the SDK never loads.
import { api, isTauri } from "../api";
import { t as tr } from "../i18n.svelte";
import { app, notify, openThread, selectRoom, updateSettings } from "../state.svelte";
import type { Backend, CallError, CallStatus, JoinOptions, Participant, RemoteTile, Session, SessionHooks } from "./model";
import type { MockBackend } from "./mock";
import { toCallError } from "./errors";
import { SDK_BUNDLED, inAppCallsAvailable } from "./availability";
import { sdkFile } from "./sdkState.svelte";
import { refreshSdkFile } from "./sdkFile";
import { startRing, startRingback, stopRing, stopRingback } from "./ringtone";
import { muted } from "../state/quiet.svelte";
import { callAudio, callEnded, demoTranscription } from "../transcribe/callTranscribe.svelte";
import { addReaction, emojiFor, pruneReactions, selfRaised, type FloatingReaction } from "./reactions";
import { directRoomFor, spaceLink } from "./incomingWindow";

export interface CallRequest {
  destination: string;
  title: string;
  video: boolean;
  /** An https link that opens the same meeting in the browser. */
  fallbackUrl: string | null;
  /** True for a call to one person. */
  direct?: boolean;
  /** Joins at once with the saved devices. Used by the demo and by retries. */
  skipPreJoin?: boolean;
  /** Starts screen sharing as soon as the call is connected. */
  startShare?: boolean;
  /** The space of the meeting, when known. A transcript can be shared there. */
  roomId?: string | null;
}

/** What the pre-join sheet returns. A null device id means the system default. */
export interface JoinChoice {
  video: boolean;
  micDeviceId: string | null;
  cameraDeviceId: string | null;
  speakerDeviceId: string | null;
}

/** A meeting that someone started in a space. */
export interface MeetingToast {
  id: string;
  space: string;
  startedBy: string | null;
  destination: string;
  fallbackUrl: string | null;
}


export interface IncomingCall { callerName: string; startedAt: number }

export interface CallState {
  status: CallStatus;
  /** True while the pre-join sheet shows. The status is "connecting" then. */
  prejoin: boolean;
  /** True when the camera did not start and the other side sees no video from me. */
  cameraFailed: boolean;
  title: string;
  /** The space of the meeting, when known. */
  roomId: string | null;
  /** The current call asked for video. Used to retry. */
  wantsVideo: boolean;
  direct: boolean;
  fallbackUrl: string | null;
  minimized: boolean;
  incoming: IncomingCall | null;
  localStream: MediaStream | null;
  remoteTiles: RemoteTile[];
  remoteShare: MediaStream | null;
  /** My own screen share, for the preview. */
  localShare: MediaStream | null;
  sharerName: string | null;
  participants: Participant[];
  audioMuted: boolean;
  videoOn: boolean;
  sharing: boolean;
  /** Time stamp in ms when the call became active. */
  startedAt: number | null;
  error: CallError | null;
  /** True when the error ended the call. False for an error the call survives. */
  errorFatal: boolean;
  /** Reactions that float over the call for a few seconds. */
  reactions: FloatingReaction[];
}

function fresh(): CallState {
  return {
    status: "idle", prejoin: false, cameraFailed: false, title: "", roomId: null, wantsVideo: true, direct: false, fallbackUrl: null, minimized: false, incoming: null,
    localStream: null, remoteTiles: [], remoteShare: null, localShare: null, sharerName: null, participants: [],
    audioMuted: false, videoOn: false, sharing: false, startedAt: null, error: null, errorFatal: false, reactions: [],
  };
}

export const call: CallState = $state(fresh());

/** Meetings that started in a space and that I have not joined or dismissed. Newest last. */
export const meetingToasts: { list: MeetingToast[] } = $state({ list: [] });
const MAX_TOASTS = 3;

let backendPromise: Promise<Backend> | null = null;
let backendToken: string | null = null;
let session: Session | null = null;
let pending: Session | null = null;
let remoteAudio: HTMLAudioElement | null = null;
let ringTimeout: ReturnType<typeof setTimeout> | undefined;
let lastRequest: CallRequest | null = null;
let unwatchSpaceMeetings: (() => void) | null = null;

export const active = () => call.status !== "idle";

// ---------- backend ----------

async function getBackend(): Promise<Backend> {
  if (!isTauri) {
    if (!backendPromise) {
      backendPromise = import("./mock").then((m) => {
        const b = m.createMockBackend();
        b.onIncoming(handleIncoming);
        b.onSpaceMeeting = addMeetingToast;
        return b;
      });
    }
    return backendPromise;
  }
  const token = await api.accessToken();
  if (backendPromise && token !== backendToken) {
    // Keep the backend and the device. Only the access token changes.
    backendToken = token;
    void import("virtual:rustyex-sdk").then((m) => m.updateToken(token)).catch(() => {});
  }
  if (!backendPromise) {
    backendToken = token;
    backendPromise = import("virtual:rustyex-sdk")
      .then((m) => m.createBackend(token))
      .then((b) => { b.onIncoming(handleIncoming); void watchSpaceMeetings(); return b; });
    backendPromise.catch(() => { backendPromise = null; });
  }
  return backendPromise;
}

/** Gives the call SDK the new access token after an OAuth refresh. Does nothing before the SDK started. */
export async function refreshCallToken() {
  if (!isTauri || !backendPromise) return;
  await getBackend().catch(() => {});
}

/** Starts the call engine in the background so that incoming calls can ring. */
export async function initCalls() {
  // The default build learns about the SDK file from the disk. Wait for the check before the gate.
  if (isTauri && !SDK_BUNDLED && !sdkFile.status) await refreshSdkFile();
  if (!inAppCallsAvailable()) return;
  if (call.status !== "idle") return;
  void getBackend().catch((e) => {
    if ((e as { name?: string })?.name === "SdkLoadError") sdkFile.error = String((e as Error).message);
    console.warn("Call service did not start.", toCallError(e, "init").detail);
  });
}

/** Stops the call engine. Runs on logout or when in-app calls are turned off. */
export async function shutdownCalls() {
  const p = backendPromise;
  backendPromise = null;
  backendToken = null;
  unwatchSpaceMeetings?.();
  unwatchSpaceMeetings = null;
  meetingToasts.list = [];
  if (session) await leaveCall();
  if (p) await p.then((b) => b.stop()).catch(() => {});
}

// ---------- session hooks ----------

function hooks(): SessionHooks {
  return {
    onRemoteTiles: (tiles) => { call.remoteTiles = tiles; },
    onRemoteAudio: (s) => {
      if (!remoteAudio) { remoteAudio = new Audio(); remoteAudio.autoplay = true; }
      remoteAudio.srcObject = s;
      callAudio.setRemote(s);
      applySpeaker();
      if (s) void remoteAudio.play().catch(() => {});
    },
    onRemoteShare: (s, name) => { call.remoteShare = s; call.sharerName = name; },
    onLocalVideo: (s) => { call.localStream = s; call.videoOn = !!s; },
    onLocalAudio: (s) => callAudio.setLocal(s),
    onParticipants: (list) => {
      call.participants = list;
      // The SDK marks the active speaker from media:activeSpeakerChanged. Remote segments get this name.
      callAudio.setSpeaker(list.find((p) => p.speaking && !p.self)?.name ?? null);
    },
    onStatus: (st) => {
      if (st === "ended") { void finishCall(); return; }
      if (call.status === "connecting" || call.status === "waiting" || call.status === "lobby" || call.status === "connected") {
        call.status = st;
        if (st !== "lobby" && call.startedAt === null) call.startedAt = Date.now();
      }
    },
    onShareState: (on, stream) => { call.sharing = on; call.localShare = on ? (stream ?? null) : null; },
    onAudioMuted: (m) => { call.audioMuted = m; callAudio.setMuted(m); },
    onReaction: (r) => {
      // My own reaction shows at once when I send it. The echo of the service stays out.
      const me = call.participants.find((p) => p.self);
      if (me && r.senderId === me.id) return;
      showReaction(r.type, r.senderName || tr("callx.svc.someone"));
    },
    onError: (e) => { call.error = e; call.errorFatal = false; },
  };
}

function resetState() {
  Object.assign(call, fresh());
  if (remoteAudio) { remoteAudio.srcObject = null; }
}

/** Sends the call sound to the saved speaker. Where setSinkId is missing the system output plays it. */
function applySpeaker() {
  const id = app.settings.speakerDeviceId;
  const el = remoteAudio as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
  if (!el?.setSinkId) return;
  void el.setSinkId(id ?? "").catch(() => {});
}

async function finishCall() {
  if (call.status === "idle") return;
  void callEnded();
  session = null;
  resetState();
  notify(tr("callx.svc.ended"));
}

function fail(e: unknown, phase: "init" | "media" | "join" | "share") {
  const err = toCallError(e, phase);
  call.error = err;
  call.errorFatal = true;
  call.prejoin = false;
  call.status = "error";
  call.minimized = false;
  void callEnded();
  const s = session;
  session = null;
  void s?.leave().catch(() => {});
}

// ---------- ringback ----------

/** True while my outgoing direct call rings and nobody has answered yet. */
export function isRinging(): boolean {
  return call.direct && call.status === "waiting" && !call.incoming && call.remoteTiles.length === 0;
}

// The ringback tone follows the call state. Settings, Audio and video turns it off.
$effect.root(() => {
  $effect(() => {
    if (isRinging() && app.settings.callRingback !== false && !muted()) startRingback();
    else stopRingback();
  });
});

// ---------- outgoing ----------

export async function startCall(req: CallRequest): Promise<void> {
  if (call.status !== "idle") {
    notify(tr("callx.svc.already"));
    return;
  }
  lastRequest = req;
  resetState();
  call.status = "connecting";
  call.title = req.title;
  call.roomId = req.roomId ?? null;
  callAudio.setMeeting(req.title, call.roomId);
  call.wantsVideo = req.video;
  call.direct = req.direct ?? false;
  call.fallbackUrl = req.fallbackUrl;
  if (!req.skipPreJoin) {
    // The pre-join sheet checks the devices. confirmPreJoin goes on from there.
    call.prejoin = true;
    return;
  }
  await beginJoin(req, {
    video: req.video,
    micDeviceId: app.settings.micDeviceId ?? null,
    cameraDeviceId: app.settings.cameraDeviceId ?? null,
    speakerDeviceId: app.settings.speakerDeviceId ?? null,
  });
}

/** The user chose Join in the pre-join sheet. Saves the devices and starts the call. */
export async function confirmPreJoin(choice: JoinChoice): Promise<void> {
  const req = lastRequest;
  if (!call.prejoin || !req) return;
  call.prejoin = false;
  call.wantsVideo = choice.video;
  await updateSettings({
    micDeviceId: choice.micDeviceId,
    cameraDeviceId: choice.cameraDeviceId,
    speakerDeviceId: choice.speakerDeviceId,
  });
  applySpeaker();
  await beginJoin(req, choice);
}

/** The user closed the pre-join sheet. */
export function cancelPreJoin() {
  if (call.prejoin) resetState();
}

async function beginJoin(req: CallRequest, choice: JoinChoice): Promise<void> {
  let backend: Backend;
  try {
    backend = await getBackend();
  } catch (e) {
    fail(e, "init");
    return;
  }
  try {
    const s = await backend.open(req.destination);
    session = s;
    s.hooks = hooks();
    await runJoin(s, choice.video, choice);
  } catch (e) {
    fail(e, "join");
  }
}

async function runJoin(s: Session, video: boolean, choice?: JoinChoice) {
  try {
    const opts: JoinOptions = {
      audio: true,
      video,
      micDeviceId: choice?.micDeviceId ?? app.settings.micDeviceId ?? null,
      cameraDeviceId: choice?.cameraDeviceId ?? app.settings.cameraDeviceId ?? null,
    };
    const result = await s.join(opts);
    if (session !== s) return;
    if (lastRequest?.startShare) void shareWhenConnected(s);
    if (result.videoError) {
      call.error = result.videoError;
      call.errorFatal = false;
      call.cameraFailed = true;
    }
  } catch (e) {
    if (session !== s) return;
    fail(e, "media");
  }
}

/** Starts screen sharing once the call is connected. Gives up after one minute, for example in a lobby. */
async function shareWhenConnected(s: Session) {
  for (let waited = 0; waited < 60_000; waited += 400) {
    if (session !== s) return;
    if (call.status === "connected") break;
    await new Promise((r) => setTimeout(r, 400));
  }
  if (session !== s || call.status !== "connected" || call.sharing) return;
  // A failure sets the share error. CallView shows it with the Open in browser button.
  await toggleShare();
}

/** Repeats the last request after an error. */
export function retryCall() {
  const req = lastRequest;
  resetState();
  if (req) void startCall(req);
}

// ---------- incoming ----------

function handleIncoming(s: Session, caller: string | null) {
  if (call.status !== "idle" || pending) {
    void s.decline();
    return;
  }
  pending = s;
  const name = caller ?? tr("callx.svc.unknownCaller");
  call.incoming = { callerName: name, startedAt: Date.now() };
  s.hooks = {
    ...hooks(),
    onStatus: (st) => {
      if (st === "ended" && pending === s) {
        clearIncoming();
        reportMissed(name);
      }
    },
  };
  if (!muted()) startRing();
  clearTimeout(ringTimeout);
  ringTimeout = setTimeout(() => {
    if (pending !== s) return;
    void declineIncoming();
    reportMissed(name);
  }, 60_000);
}

/**
 * Tells the user about a call that ended without an answer. The toast always shows.
 * The system notification follows the notification setting, Do not disturb and quiet hours.
 * A click opens the direct space with the caller when the room list has it.
 */
function reportMissed(name: string) {
  notify(tr("callx.svc.missed", { name }));
  if (muted() || app.settings.notifications === false) return;
  const room = directRoomFor(app.rooms, name);
  const body = tr(room ? "calls.missed.open" : "calls.missed.body");
  void api.notifyMissedCall(tr("calls.missed.title", { name }), body, room ? spaceLink(room.id) : null).catch(() => {});
}

function clearIncoming() {
  stopRing();
  clearTimeout(ringTimeout);
  pending = null;
  call.incoming = null;
}

/** Demo only. Shows the meeting toast, for example with ?demo&meetingToast=1. */
export async function demoMeetingToast() {
  if (isTauri) return;
  await runDemo("meetingToast");
}

/** True while a test call from the debug build rings. It has no session. */
let testRing = false;

/**
 * Debug builds only. Rings a fake call so the incoming window can be checked without a real caller.
 * Rust sends the event when RUSTYEX_TEST_INCOMING is set. Answering ends the fake call at once.
 */
export function startTestIncoming(name: string) {
  if (call.status !== "idle" || pending || testRing) return;
  testRing = true;
  call.incoming = { callerName: name, startedAt: Date.now() };
  if (!muted()) startRing();
  clearTimeout(ringTimeout);
  ringTimeout = setTimeout(() => {
    if (!testRing) return;
    testRing = false;
    clearIncoming();
    reportMissed(name);
  }, 20_000);
}

function endTestIncoming(text: string): boolean {
  if (!testRing) return false;
  testRing = false;
  clearIncoming();
  notify(text);
  return true;
}

export async function acceptIncoming(video: boolean) {
  if (endTestIncoming(video ? "Test call answered with video" : "Test call answered with audio")) return;
  const s = pending;
  const name = call.incoming?.callerName ?? tr("callx.svc.call");
  if (!s) return;
  clearIncoming();
  resetState();
  call.status = "connecting";
  call.title = name;
  callAudio.setMeeting(name, null);
  call.wantsVideo = video;
  call.direct = true;
  lastRequest = null;
  session = s;
  s.hooks = hooks();
  await runJoin(s, video);
}

export async function declineIncoming() {
  if (endTestIncoming("Test call declined")) return;
  const s = pending;
  clearIncoming();
  await s?.decline().catch(() => {});
}

// ---------- controls ----------

export async function leaveCall() {
  const s = session;
  // Leaving stops a running transcription and saves the file.
  void callEnded();
  if (!s) { resetState(); return; }
  call.status = "ending";
  session = null;
  try { await s.leave(); } catch { /* ignore */ }
  resetState();
}

export function closeError() {
  if (call.errorFatal) resetState();
  else call.error = null;
}

export async function toggleAudio() {
  const s = session;
  if (!s) return;
  const next = !call.audioMuted;
  try { await s.setAudioMuted(next); call.audioMuted = next; callAudio.setMuted(next); }
  catch (e) { call.error = toCallError(e, "media"); call.errorFatal = false; }
}

export async function toggleVideo() {
  const s = session;
  if (!s) return;
  const next = !call.videoOn;
  try {
    await s.setVideoOn(next);
    call.videoOn = next;
    if (next) { call.cameraFailed = false; if (call.error && !call.errorFatal) call.error = null; }
  } catch (e) {
    call.error = toCallError(e, "media");
    call.errorFatal = false;
  }
}

export async function toggleShare() {
  const s = session;
  if (!s) return;
  try {
    if (call.sharing) await s.stopShare();
    else await s.startShare();
  } catch (e) {
    call.error = toCallError(e, "share");
    call.errorFatal = false;
  }
}

// ---------- raise hand and reactions ----------

let reactionSeq = 0;

function showReaction(type: string, name: string) {
  const emoji = emojiFor(type);
  if (!emoji) return;
  const now = Date.now();
  const id = ++reactionSeq;
  call.reactions = addReaction(call.reactions, { id, type, emoji, name, at: now }, now);
  setTimeout(() => { call.reactions = pruneReactions(call.reactions, Date.now()); }, 4100);
}

/** True when the running session can raise a hand. */
export const canRaiseHand = () => call.status !== "idle" && !!session?.setHandRaised;
/** True when the running session can send reactions. */
export const canReact = () => call.status !== "idle" && !!session?.sendReaction;

/** Raises my hand or lowers it. */
export async function toggleHand() {
  const s = session;
  if (!s?.setHandRaised) return;
  const next = !selfRaised(call.participants);
  try { await s.setHandRaised(next); }
  catch (e) {
    call.error = { ...toCallError(e, "media"), message: tr(next ? "callx.svc.handRaiseFail" : "callx.svc.handLowerFail") };
    call.errorFatal = false;
  }
}

/** Sends a reaction to the meeting and shows it at once. */
export async function sendReaction(type: string) {
  const s = session;
  if (!s?.sendReaction) return;
  try {
    await s.sendReaction(type);
    showReaction(type, tr("callx.svc.you"));
  } catch (e) {
    call.error = { ...toCallError(e, "media"), message: tr("callx.svc.reactFail") };
    call.errorFatal = false;
  }
}

/** Tries to start the camera again after it failed. */
export async function retryCamera() {
  const s = session;
  if (!s) return;
  try {
    await s.setVideoOn(true);
    call.videoOn = true;
    call.cameraFailed = false;
    call.error = null;
  } catch (e) {
    call.error = toCallError(e, "media");
    call.errorFatal = false;
  }
}

/** Changes a device during a call. The choice is saved for the next call. */
export async function switchDevice(kind: "mic" | "camera" | "speaker", deviceId: string | null) {
  if (kind === "mic") await updateSettings({ micDeviceId: deviceId });
  else if (kind === "camera") await updateSettings({ cameraDeviceId: deviceId });
  else { await updateSettings({ speakerDeviceId: deviceId }); applySpeaker(); return; }
  const s = session;
  if (!s) return;
  try {
    await s.switchDevice(kind, deviceId);
  } catch (e) {
    call.error = toCallError(e, "media");
    call.errorFatal = false;
  }
}

export function setMinimized(v: boolean) { call.minimized = v; }

// ---------- meetings that start in a space ----------

function addMeetingToast(t: MeetingToast) {
  if (meetingToasts.list.some((x) => x.id === t.id)) return;
  meetingToasts.list = [...meetingToasts.list, t].slice(-MAX_TOASTS);
}

export function dismissMeetingToast(id: string) {
  meetingToasts.list = meetingToasts.list.filter((t) => t.id !== id);
}

/** Joins the meeting of a toast in rustyex. */
export async function joinMeetingToast(id: string) {
  const t = meetingToasts.list.find((x) => x.id === id);
  if (!t) return;
  dismissMeetingToast(id);
  await startCall({ destination: t.destination, title: t.space, video: true, fallbackUrl: t.fallbackUrl });
}

/**
 * Listens for meetings that start in a space. The SDK emits meeting:added with { meeting, type }.
 * The type is "JOIN" for a space meeting that another person started, "INCOMING" for a call to me
 * and "CREATED" for a meeting that I created. See plugin-meetings, meetings/index.ts, handleLocusEvent.
 */
async function watchSpaceMeetings() {
  unwatchSpaceMeetings?.();
  unwatchSpaceMeetings = null;
  if (!isTauri) return;
  try {
    const sdk = await import("virtual:rustyex-sdk");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const webex: any = sdk.currentWebex();
    if (!webex?.meetings?.on) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const onAdded = async ({ type, meeting }: any) => {
      if (String(type).toUpperCase() !== "JOIN" || !meeting) return;
      const id = String(meeting.id ?? "");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const own = (session as any)?.meeting?.id;
      if (!id || id === own) return;
      let info = describeSpaceMeeting(meeting);
      for (let waited = 0; !info.startedBy && waited < 1500; waited += 300) {
        await new Promise((r) => setTimeout(r, 300));
        info = describeSpaceMeeting(meeting);
      }
      if (info.joinedHere) return;
      const destination: string | null = meeting.sipUri ?? null;
      if (!destination) return;
      addMeetingToast({ id, space: info.space, startedBy: info.startedBy, destination, fallbackUrl: info.link });
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const onRemoved = ({ meetingId }: any) => dismissMeetingToast(String(meetingId));
    webex.meetings.on("meeting:added", onAdded);
    webex.meetings.on("meeting:removed", onRemoved);
    unwatchSpaceMeetings = () => {
      try { webex.meetings.off("meeting:added", onAdded); webex.meetings.off("meeting:removed", onRemoved); } catch { /* ignore */ }
    };
  } catch (e) {
    console.warn("Space meeting watch did not start.", toCallError(e, "init").detail);
  }
}

/** Reads the space name and the starter from an SDK meeting. The field names come from the SDK source. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function describeSpaceMeeting(meeting: any): { space: string; startedBy: string | null; link: string | null; joinedHere: boolean } {
  const members: { name?: string; isSelf?: boolean; isHost?: boolean; status?: string }[] = Object.values(meeting.members?.membersCollection?.members ?? {});
  const starter = members.find((m) => m.isHost && !m.isSelf && m.name) ?? members.find((m) => !m.isSelf && m.name);
  const link = meeting.meetingInfo?.webExMeetingLink ?? meeting.meetingInfo?.meetingLink ?? null;
  return {
    space: String(meeting.meetingInfo?.topic ?? meeting.title ?? tr("callx.svc.meetingInSpace")),
    startedBy: starter?.name ?? null,
    link: typeof link === "string" && /^https?:/i.test(link) ? link : null,
    joinedHere: members.some((m) => m.isSelf && m.status === "IN_MEETING"),
  };
}

// ---------- demo ----------

/** Demo only. Drives the call UI from the URL, for example ?demo&call=video or ?demo&call=incoming. */
export async function runDemo(mode: string) {
  if (isTauri) return;
  if (mode.startsWith("room:") || mode.startsWith("thread:")) {
    await selectRoom(mode.slice(mode.indexOf(":") + 1));
    if (mode.startsWith("thread:")) {
      const parent = (app.messages[app.selectedId ?? ""] ?? []).find((m) => m.replyCount > 0);
      if (parent) await openThread(parent);
    }
    return;
  }
  const backend = (await getBackend()) as MockBackend;
  if (mode === "meetingToast") { backend.simulateSpaceMeeting("Platform team", "Priya Nair"); return; }
  if (mode === "nocamera") backend.failVideoNext = true;
  if (mode === "incoming") { backend.simulateIncoming("Priya Nair"); return; }
  // ?demo&call=missed rings for three seconds and ends without an answer.
  if (mode === "missed") {
    backend.simulateIncoming("Priya Nair");
    const s = backend.lastSession;
    setTimeout(() => s?.hooks?.onStatus("ended"), 3000);
    return;
  }
  // ?demo&call=ringing shows an outgoing direct call that nobody answers.
  if (mode === "ringing") {
    backend.ringNext = true;
    await startCall({ destination: "priya@example.com", title: "Priya Nair", video: true, direct: true, fallbackUrl: "https://example.webex.com/meet/platform", skipPreJoin: true });
    return;
  }
  if (mode === "error") { await startCall({ destination: "x", title: "Demo", video: true, fallbackUrl: "https://example.webex.com/meet/demo", skipPreJoin: true }); fail(Object.assign(new Error("denied"), { name: "NotAllowedError" }), "media"); return; }
  await startCall({
    destination: mode === "direct" ? "priya@example.com" : "https://example.webex.com/meet/platform",
    title: mode === "direct" ? "Priya Nair" : "Platform stand-up",
    video: mode !== "audio",
    fallbackUrl: "https://example.webex.com/meet/platform",
    // ?demo&call=video shows the pre-join sheet. The other modes join at once.
    skipPreJoin: mode !== "video",
  });
  if (mode === "share") backend.lastSession?.showRemoteShare();
  if (mode === "selfshare" || mode === "selfsharemin") {
    await toggleShare();
    if (mode === "selfsharemin") call.minimized = true;
  }
  if (mode === "min") call.minimized = true;
  // ?demo&call=transcribe shows the transcript panel with mock lines. The mock makes no network request.
  if (mode === "transcribe") await demoTranscription(call.title);
  // ?demo&call=captions shows the caption overlay with mock lines and no transcript panel.
  if (mode === "captions") await demoTranscription(call.title, true);
}
