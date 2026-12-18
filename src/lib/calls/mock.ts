// Demo backend. It runs in a normal browser without the SDK. Video comes from canvas streams.
import { t } from "../i18n.svelte";
import { hostHub } from "./model";
import type { Backend, CallLayout, HostControls, JoinOptions, JoinResult, LobbyMember, Participant, RemoteTile, Session, SessionHooks } from "./model";
import type { DeviceInfo } from "./devices";

/** Fake devices for demo mode. The pre-join sheet and the device menu use them in a plain browser. */
export function fakeDevices(): DeviceInfo[] {
  return [
    { deviceId: "mic-builtin", label: "MacBook Pro Microphone", kind: "audioinput" },
    { deviceId: "mic-usb", label: "USB Headset Microphone", kind: "audioinput" },
    { deviceId: "cam-builtin", label: "FaceTime HD Camera", kind: "videoinput" },
    { deviceId: "cam-ext", label: "External Webcam", kind: "videoinput" },
    { deviceId: "spk-builtin", label: "MacBook Pro Speakers", kind: "audiooutput" },
    { deviceId: "spk-usb", label: "USB Headset", kind: "audiooutput" },
  ];
}

/** Fake microphone level from 0 to 1 for a time in ms. It moves like speech. */
export function fakeLevel(ms: number): number {
  const t = ms / 1000;
  const env = Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.45 + 1));
  return Math.min(1, env * (0.7 + 0.3 * Math.abs(Math.sin(t * 9))));
}

/** A moving picture for the camera preview in demo mode. */
export function fakeCameraStream(): MediaStream {
  return canvasStream("Camera preview", 20, 640, 360);
}

const NAMES = ["Priya Nair", "Jonas Weber", "Mei Tanaka", "Carlos Ruiz", "Sam Okoye", "Lena Fischer", "Tomas Novak", "Aiko Sato", "Rosa Lima"];
const LOBBY = ["Dana Whitfield", "Omar Haddad"];

function canvasStream(label: string, hue: number, w = 640, h = 360, fps = 12): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  let t = 0;
  const draw = () => {
    t += 1;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "hsl(" + hue + ",55%,38%)");
    grad.addColorStop(1, "hsl(" + ((hue + 50) % 360) + ",60%,22%)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.14)";
    const x = w / 2 + Math.cos(t / 14) * w * 0.28;
    const y = h / 2 + Math.sin(t / 11) * h * 0.22;
    g.beginPath();
    g.arc(x, y, h * 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.font = "600 " + Math.round(h / 8) + "px sans-serif";
    g.textAlign = "center";
    g.fillText(label, w / 2, h / 2 + h / 24);
  };
  draw();
  const timer = setInterval(draw, 1000 / fps);
  const stream = canvas.captureStream(fps);
  stream.getVideoTracks()[0]?.addEventListener("ended", () => clearInterval(timer));
  return stream;
}

export class MockSession implements Session, HostControls {
  hooks: SessionHooks | null = null;
  private people: Participant[] = [];
  private tiles: RemoteTile[] = [];
  private streams: MediaStream[] = [];
  private hasLocal = false;
  private audioMuted = false;
  private videoOn = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lobby: LobbyMember[] = [];
  private layout: CallLayout = "gallery";
  private joinedCount = 0;
  private localView: MediaStream | null = null;
  private selfHand = false;
  private others = new Set<string>();

  /** Demo only. The call rings and nobody answers. */
  ringOnly = false;

  constructor(private count: number, private failVideo = false) {}

  async join(opts: JoinOptions): Promise<JoinResult> {
    await new Promise((r) => setTimeout(r, 300));
    if (this.ringOnly) {
      this.videoOn = opts.video;
      this.people = [{ id: "me", name: "You", self: true, host: false, audioMuted: false, videoMuted: !opts.video, speaking: false }];
      if (opts.video) this.startLocal();
      this.emit();
      this.hooks?.onStatus("waiting");
      return {};
    }
    const camFails = opts.video && this.failVideo;
    if (camFails) opts = { ...opts, video: false };
    this.videoOn = opts.video;
    const others = NAMES.slice(0, this.count);
    this.joinedCount = others.length;
    // Demo: a group meeting has two people in the lobby. Add ?crowd to the page URL for 8 people.
    this.lobby = this.count > 1 ? LOBBY.map((name, i) => ({ id: "lobby" + i, name })) : [];
    this.tiles = others.map((name, i) => {
      const stream = canvasStream(name, 200 + i * 55);
      this.streams.push(stream);
      return { id: "p" + i, name, stream, speaking: false, videoMuted: false };
    });
    this.people = [
      { id: "me", name: "You", self: true, host: this.count > 1, audioMuted: false, videoMuted: !opts.video, speaking: false },
      ...others.map((name, i) => ({ id: "p" + i, name, self: false, host: i === 0, audioMuted: i === 2, videoMuted: false, speaking: false })),
    ];
    if (opts.video) this.startLocal();
    this.emit();
    this.hooks?.onStatus("connected");
    // Demo: the second person raises a hand and reacts after a short time.
    if (this.count > 1) {
      setTimeout(() => this.otherHand("p1", true), 2500);
      setTimeout(() => this.timer && this.hooks?.onReaction?.({ senderId: "p0", senderName: others[0], type: "clap" }), 3500);
    }
    let n = 0;
    this.timer = setInterval(() => {
      n += 1;
      const speaker = n % (others.length + 1);
      this.tiles = this.tiles.map((t, i) => ({ ...t, speaking: speaker === i + 1 }));
      this.people = this.people.map((p, i) => ({ ...p, speaking: speaker === i, handRaised: p.self ? this.selfHand : this.others.has(p.id) }));
      this.emit();
    }, 2000);
    if (camFails) {
      return { videoError: { code: "denied", message: t("callx.err.noCameraDenied") } };
    }
    return {};
  }

  /** Demo. The fake camera has no background effect. */
  private startLocal() {
    const local = canvasStream("You", 20, 320, 240);
    this.hasLocal = true;
    this.streams.push(local);
    this.localView = local;
    if (this.videoOn) this.hooks?.onLocalVideo(local);
  }

  /** Demo. Raises or lowers the hand of another person. */
  private otherHand(id: string, on: boolean) {
    if (!this.timer || !this.people.some((p) => p.id === id)) return;
    if (on) this.others.add(id); else this.others.delete(id);
    this.people = this.people.map((p) => (p.id === id ? { ...p, handRaised: on } : p));
    this.emit();
  }

  async setHandRaised(raised: boolean) {
    this.selfHand = raised;
    this.people = this.people.map((p) => (p.self ? { ...p, handRaised: raised } : p));
    this.emit();
  }

  async sendReaction(_type: string) {}

  /** Demo only. Switching a device has no stream to replace. */
  async switchDevice(_kind: "mic" | "camera", _deviceId: string | null): Promise<void> {}

  private emit() {
    this.hooks?.onRemoteTiles(this.tiles);
    this.hooks?.onParticipants(this.people);
    hostHub.publish(this, { host: this.count > 1, lobby: this.lobby, galleryAvailable: this.count > 1 });
  }

  /** Demo. Moves people from the lobby into the call. */
  async admit(ids: string[]): Promise<void> {
    await new Promise((r) => setTimeout(r, 150));
    const let_in = this.lobby.filter((l) => ids.includes(l.id));
    this.lobby = this.lobby.filter((l) => !ids.includes(l.id));
    for (const l of let_in) {
      const i = this.joinedCount++;
      const stream = canvasStream(l.name, 200 + i * 55);
      this.streams.push(stream);
      this.tiles = [...this.tiles, { id: "p" + i, name: l.name, stream, speaking: false, videoMuted: false }];
      this.people = [...this.people, { id: "p" + i, name: l.name, self: false, host: false, audioMuted: false, videoMuted: false, speaking: false }];
    }
    this.emit();
  }

  /** Demo. The layout is drawn by the UI. Nothing to change here. */
  async setLayout(layout: CallLayout): Promise<void> {
    this.layout = layout;
  }

  async decline() { this.stopAll(); }

  async leave() { this.stopAll(); }

  private stopAll() {
    hostHub.release(this);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.localView = null;
    for (const s of this.streams) s.getTracks().forEach((t) => t.stop());
    this.streams = [];
  }

  async setAudioMuted(muted: boolean) {
    this.audioMuted = muted;
    this.people = this.people.map((p) => (p.self ? { ...p, audioMuted: muted } : p));
    this.emit();
  }

  async setVideoOn(on: boolean) {
    this.failVideo = false;
    this.videoOn = on;
    if (on && !this.hasLocal) this.startLocal();
    else if (on && this.localView) this.hooks?.onLocalVideo(this.localView);
    this.people = this.people.map((p) => (p.self ? { ...p, videoMuted: !on } : p));
    this.emit();
  }

  async startShare() {
    const s = canvasStream("Your screen", 30, 1280, 720, 6);
    this.streams.push(s);
    this.hooks?.onShareState(true, s);
  }

  async stopShare() {
    this.hooks?.onShareState(false);
  }

  /** Demo only. Shows a screen share from the first remote person. */
  showRemoteShare() {
    const s = canvasStream("Shared screen", 150, 1280, 720, 6);
    this.streams.push(s);
    this.hooks?.onRemoteShare(s, NAMES[0]);
  }

  get state() { return { audioMuted: this.audioMuted, videoOn: this.videoOn }; }
}

export interface MockBackend extends Backend {
  /** Demo only. Rings as if a person called. */
  simulateIncoming(name: string): void;
  /** Demo only. Shows the toast for a meeting that started in a space. */
  simulateSpaceMeeting(space: string, startedBy: string): void;
  /** Demo only. The next session fails to start the camera. */
  failVideoNext: boolean;
  /** Demo only. The next session rings and nobody answers. */
  ringNext: boolean;
  /** The service sets this. It runs when a meeting starts in a space. */
  onSpaceMeeting: ((m: { id: string; space: string; startedBy: string | null; destination: string; fallbackUrl: string | null }) => void) | null;
  lastSession: MockSession | null;
}

export function createMockBackend(): MockBackend {
  let incoming: ((s: Session, caller: string | null) => void) | null = null;
  const backend: MockBackend = {
    lastSession: null,
    failVideoNext: false,
    ringNext: false,
    onSpaceMeeting: null,
    async open(destination: string) {
      await new Promise((r) => setTimeout(r, 200));
      // The test avoids the text of the SDK package scope, so a grep for the scope finds nothing in a default build.
      const direct = !/^https?:/i.test(destination) && destination.split("@")[1] !== "webex.com";
      const crowd = typeof location !== "undefined" && new URLSearchParams(location.search).has("crowd");
      const s = new MockSession(direct ? 1 : crowd ? 8 : 4, backend.failVideoNext);
      s.ringOnly = backend.ringNext;
      backend.failVideoNext = false;
      backend.ringNext = false;
      backend.lastSession = s;
      return s;
    },
    onIncoming(cb) { incoming = cb; },
    async stop() { incoming = null; },
    simulateIncoming(name: string) {
      const s = new MockSession(1);
      backend.lastSession = s;
      incoming?.(s, name);
    },
    simulateSpaceMeeting(space: string, startedBy: string) {
      backend.onSpaceMeeting?.({ id: "demo-" + space, space, startedBy, destination: "https://example.webex.com/meet/platform", fallbackUrl: "https://example.webex.com/meet/platform" });
    },
  };
  return backend;
}
