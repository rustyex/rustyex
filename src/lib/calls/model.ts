// Types shared by the call service, the UI and the two backends.
// The real backend (sdk.ts) and the demo backend (mock.ts) both implement Backend.

export type CallStatus = "idle" | "connecting" | "waiting" | "lobby" | "connected" | "ending" | "error";

export interface Participant {
  id: string;
  name: string;
  self: boolean;
  host: boolean;
  audioMuted: boolean;
  videoMuted: boolean;
  speaking: boolean;
  /** True while the person has a raised hand. */
  handRaised?: boolean;
}

export type CallLayout = "speaker" | "gallery";

/** A person who waits in the lobby of a meeting. */
export interface LobbyMember {
  id: string;
  name: string;
}

/** What the host controls need to know. */
export interface HostState {
  /** True when I am host or cohost and can admit people. */
  host: boolean;
  lobby: LobbyMember[];
  /** True when the session can send one video per person. */
  galleryAvailable: boolean;
}

/** What the host controls can do. */
export interface HostControls {
  admit(ids: string[]): Promise<void>;
  setLayout(layout: CallLayout): Promise<void>;
}

const NO_HOST: HostState = { host: false, lobby: [], galleryAvailable: false };

/**
 * Shared state of the running session for the host controls.
 * A session publishes here. CallView reads here. The call service needs no change.
 */
class HostHub {
  private current: HostControls | null = null;
  private snapshot: HostState = NO_HOST;
  private subs = new Set<() => void>();

  get controls(): HostControls | null { return this.current; }
  get state(): HostState { return this.snapshot; }

  publish(controls: HostControls, state: HostState): void {
    if (this.current === controls && JSON.stringify(this.snapshot) === JSON.stringify(state)) return;
    this.current = controls;
    this.snapshot = state;
    this.subs.forEach((fn) => fn());
  }

  release(controls: HostControls): void {
    if (this.current !== controls) return;
    this.current = null;
    this.snapshot = NO_HOST;
    this.subs.forEach((fn) => fn());
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }
}

export const hostHub = new HostHub();

/** Columns of the gallery grid for a number of tiles. */
export function galleryCols(count: number): number {
  return count <= 1 ? 1 : count <= 4 ? 2 : 3;
}

/** The most recent speaker, else the first tile. Used for the speaker layout. */
export function pickMain(tiles: RemoteTile[]): RemoteTile | null {
  return tiles.find((t) => t.speaking) ?? tiles[0] ?? null;
}

/** One remote video picture. The Webex default mode sends one mixed picture for all people. */
export interface RemoteTile {
  id: string;
  name: string;
  stream: MediaStream | null;
  speaking: boolean;
  videoMuted: boolean;
}

export type CallErrorCode =
  | "no-device"
  | "device-busy"
  | "denied"
  | "no-media-api"
  | "init"
  | "unsupported"
  | "share-unavailable"
  | "join"
  | "other";

export interface CallError {
  code: CallErrorCode;
  /** Readable text for the user. */
  message: string;
  /** Raw error text for a details section. It never holds a token. */
  detail?: string;
}

export interface JoinOptions {
  audio: boolean;
  video: boolean;
  /** Device ids. null or missing means the system default. */
  micDeviceId?: string | null;
  cameraDeviceId?: string | null;
}

export interface JoinResult {
  /** Set when the camera failed and the call went on with audio only. */
  videoError?: CallError;
}

/** Callbacks from a session to the call service. */
export interface SessionHooks {
  onRemoteTiles(tiles: RemoteTile[]): void;
  onRemoteAudio(stream: MediaStream | null): void;
  /** The local microphone stream as it is sent. Transcription reads it. Optional, the demo backend has none. */
  onLocalAudio?(stream: MediaStream | null): void;
  onRemoteShare(stream: MediaStream | null, sharerName: string | null): void;
  onLocalVideo(stream: MediaStream | null): void;
  onParticipants(list: Participant[]): void;
  onStatus(status: "waiting" | "lobby" | "connected" | "ended"): void;
  /** stream is the local screen share, for the small preview. */
  onShareState(sharing: boolean, stream?: MediaStream | null): void;
  onAudioMuted(muted: boolean): void;
  /** A person sent a reaction. senderId is the participant id. Optional, the backend may not support reactions. */
  onReaction?(reaction: { senderId: string; senderName: string; type: string }): void;
  onError(error: CallError): void;
}

export interface Session {
  hooks: SessionHooks | null;
  join(opts: JoinOptions): Promise<JoinResult>;
  decline(): Promise<void>;
  leave(): Promise<void>;
  setAudioMuted(muted: boolean): Promise<void>;
  setVideoOn(on: boolean): Promise<void>;
  startShare(): Promise<void>;
  stopShare(): Promise<void>;
  /** Swaps the microphone or camera stream during a call. null means the system default. */
  switchDevice(kind: "mic" | "camera", deviceId: string | null): Promise<void>;
  /** Raises or lowers my hand. Missing when the backend has no raise hand. */
  setHandRaised?(raised: boolean): Promise<void>;
  /** Sends a meeting reaction such as "clap". Missing when the backend has no reactions. */
  sendReaction?(type: string): Promise<void>;
}

export interface Backend {
  /** Creates a session for a meeting link, a SIP address or an email. */
  open(destination: string): Promise<Session>;
  /** The callback runs for each incoming call. caller can be null when the SDK gives no name. */
  onIncoming(cb: (session: Session, caller: string | null) => void): void;
  stop(): Promise<void>;
}
