// Connects a call to the transcription session.
// The call service reports streams, mute and the active speaker here. CallView shows the dialogs and the panel.
// Audio and text stay on this computer. Sharing a transcript needs a click.
import { api, isTauri } from "../api";
import { app, notify, notifyActions, setView } from "../state.svelte";
import type { ModelStatus, TranscriptInfo } from "../types";
import { errText } from "../util";
import { capturePcm, type PcmCapture } from "./capture";
import { pushPcm, startTranscription, stopTranscription, transcription } from "./session.svelte";

export const UNKNOWN_SPEAKER = "Unknown speaker";

/** UI state of transcription in a call. */
export const callTx = $state({
  /** The dialog that shows. "download" comes first when the model is missing. */
  step: null as null | "download" | "consent",
  model: null as ModelStatus | null,
  panelOpen: false,
  /** Live captions over the video. They read the lines of the running session. */
  captions: false,
  /** Set while the Captions button starts the session. The transcript panel stays closed then. */
  captionsOnly: false,
  error: "",
});

/** Asks the transcripts list to open a file. MeetingsView and TranscriptsList read it. */
export const transcriptsUi = $state({ openName: null as string | null, /** The line to show first, counted from 0. */ openLine: null as number | null });

let meeting = { title: "", roomId: null as string | null };
let local: MediaStream | null = null;
let remote: MediaStream | null = null;
let muted = false;
let speaker: string | null = null;
let localCap: PcmCapture | null = null;
let remoteCap: PcmCapture | null = null;
let localGen = 0;
let remoteGen = 0;

const running = () => transcription.sessionId !== null && transcription.status !== "stopping";
const myName = () => app.me?.displayName || "Me";

/** Hooks for the call service. */
export const callAudio = {
  setMeeting(title: string, roomId: string | null) { meeting = { title, roomId }; },
  setLocal(s: MediaStream | null) { local = s; void syncLocal(true); },
  setRemote(s: MediaStream | null) { remote = s; void syncRemote(true); },
  /** A muted mic pauses the "me" source. The gap in time ends its open segment. */
  setMuted(m: boolean) { muted = m; },
  /** The name of the person who speaks now. null keeps the last known name. */
  setSpeaker(name: string | null) { if (name) speaker = name; },
};

async function syncLocal(changed: boolean) {
  const gen = ++localGen;
  if (changed || !running() || !local) { const c = localCap; localCap = null; await c?.stop().catch(() => {}); }
  if (!running() || !local || localCap || !isTauri) return;
  try {
    const cap = await capturePcm(local, (pcm) => { if (!muted) pushPcm("me", myName(), pcm); });
    if (gen !== localGen) { await cap.stop(); return; }
    localCap = cap;
  } catch (e) {
    callTx.error = "The microphone could not be captured. " + errText(e);
  }
}

async function syncRemote(changed: boolean) {
  const gen = ++remoteGen;
  if (changed || !running() || !remote) { const c = remoteCap; remoteCap = null; await c?.stop().catch(() => {}); }
  if (!running() || !remote || remoteCap || !isTauri) return;
  try {
    const cap = await capturePcm(remote, (pcm) => pushPcm("remote", speaker ?? UNKNOWN_SPEAKER, pcm));
    if (gen !== remoteGen) { await cap.stop(); return; }
    remoteCap = cap;
  } catch (e) {
    callTx.error = "The call audio could not be captured. " + errText(e);
  }
}

/** The Transcribe button. Shows the download prompt when the model is missing, else the consent dialog. */
export async function requestTranscription() {
  if (transcription.status !== "idle") { callTx.panelOpen = true; return; }
  callTx.error = "";
  try {
    const status = await api.transcribeModelStatus();
    callTx.model = status;
    callTx.step = status.present ? "consent" : "download";
  } catch (e) {
    notify("Could not check the speech model. " + errText(e));
  }
}

/** The download prompt finished. Consent comes next. */
export function modelDownloaded(status: ModelStatus) {
  callTx.model = status;
  callTx.step = status.present ? "consent" : null;
}

export function closeStep() {
  callTx.step = null;
  // The user turned captions on but declined the model download or the consent.
  if (callTx.captionsOnly && transcription.status === "idle") { callTx.captions = false; callTx.captionsOnly = false; }
}

/** The Captions button. Without a session it asks for consent first, like the Transcribe button. */
export async function toggleCaptions() {
  if (callTx.captions) { callTx.captions = false; callTx.captionsOnly = false; return; }
  callTx.captions = true;
  if (transcription.status === "idle") {
    callTx.captionsOnly = true;
    await requestTranscription();
  }
}

/** The user checked the consent box and clicked Start. */
export async function confirmConsent() {
  callTx.step = null;
  await beginTranscription();
}

async function beginTranscription() {
  try {
    await startTranscription(meeting.title || "Meeting", meeting.roomId);
  } catch (e) {
    notify("Could not start the transcription. " + errText(e));
    callTx.captions = false;
    callTx.captionsOnly = false;
    return;
  }
  callTx.panelOpen = !callTx.captionsOnly;
  callTx.captionsOnly = false;
  await Promise.all([syncLocal(false), syncRemote(false)]);
}

/** Demo only. Starts at once with the mock, so the panel shows mock lines. */
export async function demoTranscription(title: string, captionsOnly = false) {
  if (isTauri) return;
  meeting = { title, roomId: meeting.roomId };
  if (captionsOnly) { callTx.captions = true; callTx.captionsOnly = true; }
  await beginTranscription();
}

/** Stops the session, saves the file and shows a toast. Runs on Stop and when the call ends. */
export async function stopCallTranscription() {
  if (!transcription.sessionId) return;
  const caps = [localCap, remoteCap];
  localCap = remoteCap = null;
  localGen++;
  remoteGen++;
  // Stop the captures first, so their last short chunks still go to the session.
  await Promise.all(caps.map((c) => c?.stop().catch(() => {})));
  let info: TranscriptInfo | null = null;
  try {
    info = await stopTranscription();
  } catch (e) {
    notify("Could not save the transcript. " + errText(e));
    return;
  }
  callTx.panelOpen = false;
  callTx.captions = false;
  if (!info) { notify("Nobody spoke, so no transcript was saved."); return; }
  const saved = info;
  const actions = [{ label: "Open transcript", run: () => openTranscript(saved.name) }];
  if (saved.roomId) actions.push({ label: "Share in space", run: () => void shareTranscript(saved) });
  notifyActions("The transcript is saved on this computer.", actions);
}

/** The call ended. Clears the streams and saves a running transcript. */
export async function callEnded() {
  local = remote = null;
  speaker = null;
  muted = false;
  callTx.step = null;
  callTx.error = "";
  callTx.captions = false;
  callTx.captionsOnly = false;
  await stopCallTranscription();
}

export function openTranscript(name: string, line: number | null = null) {
  transcriptsUi.openLine = line;
  transcriptsUi.openName = name;
  setView("meetings");
}

async function shareTranscript(t: TranscriptInfo) {
  try {
    await api.transcriptShare(t.name, t.roomId);
    notify("Shared the transcript to the space.");
  } catch (e) {
    notify("Could not share the transcript. " + errText(e));
  }
}
