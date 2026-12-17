// UNUSED. Calls and the preview use the Cisco SDK effect. Kept for the later SIP path.
// WKWebView ignores ctx.filter and the canvas compositing fails there, so nothing blurs.
// Video background pipeline. It reads a camera track, finds the person and draws a new picture.
// APIs used: HTMLVideoElement, 2D canvas, canvas.captureStream and the MediaPipe Wasm runtime with WebGL2.
// It needs no insertable streams and no MediaStreamTrackProcessor, so it runs in WKWebView.
import { coverRect, type BackgroundLook } from "./choice";
import { loadSegmenter, type PersonMask, type Segmenter } from "./segmenter";

/** At most this many frames a second. */
const FPS = 30;
const FRAME_MS = 1000 / FPS;
/** Width of the picture the segmenter reads. The model itself works at 256 by 144. */
const SEG_W = 256;
/** Blur radius in px for a 640 px wide frame. */
const BLUR_PX = 12;
/** Share of the previous mask in each new mask. Calms flicker at the edges. */
const MASK_KEEP = 0.3;

/**
 * True when ctx.filter really blurs. WebKit has the property but ignores it, so test it once.
 * A white dot is drawn with a blur. A real blur spreads light to the neighbor pixel.
 */
let filterChecked: boolean | null = null;
function canvasFilterWorks(): boolean {
  if (filterChecked !== null) return filterChecked;
  try {
    const c = document.createElement("canvas");
    c.width = 9; c.height = 9;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g || !("filter" in g)) return (filterChecked = false);
    g.fillStyle = "#000"; g.fillRect(0, 0, 9, 9);
    const dot = document.createElement("canvas");
    dot.width = 1; dot.height = 1;
    const dg = dot.getContext("2d")!; dg.fillStyle = "#fff"; dg.fillRect(0, 0, 1, 1);
    g.filter = "blur(2px)";
    g.drawImage(dot, 4, 4);
    g.filter = "none";
    filterChecked = g.getImageData(6, 4, 1, 1).data[0] > 0;
  } catch {
    filterChecked = false;
  }
  return filterChecked;
}

export interface Pipeline {
  /** The processed video track. It ends when the pipeline is disposed. */
  readonly track: MediaStreamTrack;
  setLook(look: BackgroundLook): void;
  /** Stops the timer and the output track. The input track keeps running. */
  dispose(): void;
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext("2d");
  if (!g) throw new Error("No 2D canvas");
  return g;
}

/**
 * Starts a pipeline for a camera track. Until the segmenter is ready, and when it fails,
 * the output shows only the background. A blur look then shows the whole frame blurred.
 */
export function createPipeline(input: MediaStreamTrack, look: BackgroundLook, onError?: (e: unknown) => void): Pipeline {
  const set = input.getSettings();
  let w = set.width || 640;
  let h = set.height || 480;

  // WebKit may not decode a video that is not in the document. Keep the elements in a hidden box.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1";
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = new MediaStream([input]);
  const out = canvas(w, h);
  host.append(video, out);
  document.body.appendChild(host);
  void video.play().catch(() => {});

  const g = ctx2d(out);
  const track = out.captureStream(FPS).getVideoTracks()[0];

  let segW = SEG_W;
  let segH = Math.round((SEG_W * h) / w);
  const seg = canvas(segW, segH);
  const segG = ctx2d(seg);
  const person = canvas(w, h);
  const personG = ctx2d(person);
  let maskCanvas: HTMLCanvasElement | null = null;
  let maskG: CanvasRenderingContext2D | null = null;
  let maskImg: ImageData | null = null;
  let prevMask: Float32Array | null = null;
  let haveMask = false;

  // Small canvases for the blur fallback. Down and up scaling smooths the picture.
  const small1 = canvas(Math.max(8, Math.round(w / 4)), Math.max(8, Math.round(h / 4)));
  const small2 = canvas(Math.max(4, Math.round(w / 24)), Math.max(4, Math.round(h / 24)));
  const small1G = ctx2d(small1);
  const small2G = ctx2d(small2);

  let current = look;
  let image: HTMLImageElement | null = null;
  let imageUrl = "";
  let imageReady = false;
  let failed = false;
  let segmenter: Segmenter | null = null;
  let stopped = false;
  let blank = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function loadImage(url: string) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => { if (image === img) imageReady = true; };
    img.onerror = () => { if (image === img) { image = null; imageReady = false; } };
    image = img;
    imageUrl = url;
    imageReady = false;
    img.src = url;
  }
  if (current.kind === "image") loadImage(current.url);

  loadSegmenter().then(
    (s) => { if (!stopped) segmenter = s; },
    (e) => { if (!stopped) { failed = true; onError?.(e); } },
  );

  function resize(vw: number, vh: number) {
    w = vw;
    h = vh;
    out.width = person.width = w;
    out.height = person.height = h;
    segW = SEG_W;
    segH = Math.round((SEG_W * h) / w);
    seg.width = segW;
    seg.height = segH;
    small1.width = Math.max(8, Math.round(w / 4));
    small1.height = Math.max(8, Math.round(h / 4));
    small2.width = Math.max(4, Math.round(w / 24));
    small2.height = Math.max(4, Math.round(h / 24));
    prevMask = null;
    haveMask = false;
  }

  function updateMask(m: PersonMask) {
    if (!maskCanvas || maskCanvas.width !== m.width || maskCanvas.height !== m.height) {
      maskCanvas = canvas(m.width, m.height);
      maskG = ctx2d(maskCanvas);
      maskImg = maskG.createImageData(m.width, m.height);
      maskImg.data.fill(255);
      prevMask = null;
    }
    const px = maskImg!.data;
    const keep = prevMask && prevMask.length === m.data.length ? prevMask : null;
    for (let i = 0; i < m.data.length; i++) {
      let v = m.data[i];
      if (keep) v = keep[i] * MASK_KEEP + v * (1 - MASK_KEEP);
      m.data[i] = v;
      // Sharpen the soft edge a little. Values below 0.2 are background, above 0.8 person.
      const a = Math.min(1, Math.max(0, (v - 0.2) / 0.6));
      px[i * 4 + 3] = a * 255;
    }
    prevMask = m.data;
    maskG!.putImageData(maskImg!, 0, 0);
    haveMask = true;
  }

  function drawBlur() {
    if (canvasFilterWorks()) {
      const r = Math.max(2, Math.round((BLUR_PX * w) / 640));
      g.filter = "blur(" + r + "px)";
      // Draw a bit larger so the blurred border does not fade to black.
      g.drawImage(video, -r * 2, -r * 2, w + r * 4, h + r * 4);
      g.filter = "none";
      return;
    }
    // Down to 1/24, back up to 1/4, then to full size. Two smooth steps hide the blocks.
    small1G.imageSmoothingEnabled = true;
    small1G.drawImage(video, 0, 0, small1.width, small1.height);
    small2G.drawImage(small1, 0, 0, small2.width, small2.height);
    small1G.drawImage(small2, 0, 0, small1.width, small1.height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(small1, 0, 0, w, h);
  }

  function drawBackground() {
    // Without a mask the person would vanish behind an image. Blur keeps them visible.
    if (failed) { drawBlur(); return; }
    if (current.kind === "image" && image && imageReady) {
      const r = coverRect(image.naturalWidth, image.naturalHeight, w, h);
      g.drawImage(image, r.x, r.y, r.w, r.h);
    } else if (current.kind === "image" && image) {
      g.fillStyle = "#1b1e24";
      g.fillRect(0, 0, w, h);
    } else {
      drawBlur();
    }
  }

  function frame() {
    // A muted camera disables its track. Skip all work and send black once.
    if (!input.enabled) {
      if (!blank) { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); blank = true; }
      return;
    }
    blank = false;
    if (video.readyState < 2 || !video.videoWidth) return;
    if (video.videoWidth !== w || video.videoHeight !== h) resize(video.videoWidth, video.videoHeight);
    if (segmenter) {
      segG.drawImage(video, 0, 0, segW, segH);
      try {
        const m = segmenter.segment(seg);
        if (m) updateMask(m);
      } catch (e) {
        segmenter = null;
        haveMask = false;
        failed = true;
        onError?.(e);
      }
    }
    drawBackground();
    if (haveMask && maskCanvas) {
      personG.globalCompositeOperation = "copy";
      personG.imageSmoothingEnabled = true;
      personG.drawImage(maskCanvas, 0, 0, w, h);
      personG.globalCompositeOperation = "source-in";
      personG.drawImage(video, 0, 0, w, h);
      g.drawImage(person, 0, 0);
    }
  }

  function dispose(reason = "call") {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    track.stop();
    video.pause();
    video.srcObject = null;
    host.remove();
    image = null;
    segmenter = null;
  }

  // A timer keeps running when the window is in the background. requestAnimationFrame would stop.
  function loop() {
    if (stopped) return;
    // An unplugged camera ends its track. Nothing else may dispose the pipeline then.
    if (input.readyState === "ended") { dispose("input ended"); return; }
    const t0 = performance.now();
    try { frame(); frames++; } catch (e) { if (!frameErr) { frameErr = true; console.warn("Background frame failed.", e); } }
    const spent = performance.now() - t0;
    timer = setTimeout(loop, Math.max(4, FRAME_MS - spent));
  }
  let frames = 0;
  let frameErr = false;
  loop();

  return {
    track,
    setLook(next) {
      current = next;
      if (next.kind === "image") {
        if (imageUrl !== next.url) loadImage(next.url);
      } else {
        image = null;
        imageUrl = "";
        imageReady = false;
      }
    },
    dispose,
  };
}
