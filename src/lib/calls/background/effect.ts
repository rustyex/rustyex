// UNUSED. Calls use the Cisco SDK effect. Kept for the later SIP path.
// It wraps pipeline.ts, and WKWebView ignores ctx.filter, so the compositing fails there.
// Camera effect for the Webex SDK streams. A LocalCameraStream from @webex/media-helpers accepts it
// with addEffect. The stream then sends the effect output, and the SDK swaps the sent track on its own.
// The object has the shape of BaseEffect from @webex/web-media-effects, which webrtc-core calls.
import type { BackgroundLook } from "./choice";
import { createPipeline, type Pipeline } from "./pipeline";

/** Effect kind on the stream. One effect of a kind can be active. */
export const BACKGROUND_EFFECT_KIND = "rustyex-background";

type Handler = (...args: unknown[]) => void;
let seq = 0;

export class BackgroundEffect {
  readonly id = "rustyex-background-" + ++seq;
  readonly kind = BACKGROUND_EFFECT_KIND;
  isEnabled = false;
  private pipeline: Pipeline | null = null;
  private input: MediaStreamTrack | null = null;
  private handlers = new Map<string, Set<Handler>>();

  constructor(private look: BackgroundLook, private onError?: (e: unknown) => void) {}

  on(event: string, fn: Handler) {
    let set = this.handlers.get(event);
    if (!set) { set = new Set(); this.handlers.set(event, set); }
    set.add(fn);
  }

  off(event: string, fn: Handler) {
    this.handlers.get(event)?.delete(fn);
  }

  private emit(event: string, ...args: unknown[]) {
    for (const fn of [...(this.handlers.get(event) ?? [])]) {
      try { fn(...args); } catch { /* a listener error must not stop the others */ }
    }
  }

  /** webrtc-core calls this with the camera track. Returns the processed track. */
  async load(track: MediaStreamTrack): Promise<MediaStreamTrack> {
    this.pipeline?.dispose();
    this.input = track;
    this.pipeline = createPipeline(track, this.look, this.onError);
    return this.pipeline.track;
  }

  getOutputTrack(): MediaStreamTrack | undefined {
    return this.pipeline?.track;
  }

  async replaceInputTrack(track: MediaStreamTrack): Promise<void> {
    const old = this.pipeline;
    this.input = track;
    this.pipeline = createPipeline(track, this.look, this.onError);
    if (this.isEnabled) this.emit("track-updated", this.pipeline.track);
    old?.dispose();
  }

  async enable(): Promise<void> {
    if (!this.pipeline) return;
    this.isEnabled = true;
    this.emit("track-updated", this.pipeline.track);
  }

  async disable(): Promise<void> {
    this.isEnabled = false;
    if (this.input) this.emit("track-updated", this.input);
  }

  async setEnabled(on: boolean): Promise<void> {
    await (on ? this.enable() : this.disable());
  }

  /** Changes the blur or the image without a new track. */
  setLook(look: BackgroundLook) {
    this.look = look;
    this.pipeline?.setLook(look);
  }

  async dispose(): Promise<void> {
    this.isEnabled = false;
    this.pipeline?.dispose();
    this.pipeline = null;
    this.input = null;
    this.emit("disposed");
    this.handlers.clear();
  }
}
