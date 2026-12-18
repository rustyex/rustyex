// A short ring tone made with the Web Audio API. There is no audio file.

let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function burst(at: number, ac: AudioContext) {
  for (const freq of [440, 480]) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.08, at + 0.03);
    gain.gain.setValueAtTime(0.08, at + 0.35);
    gain.gain.linearRampToValueAtTime(0, at + 0.4);
    osc.connect(gain).connect(ac.destination);
    osc.start(at);
    osc.stop(at + 0.45);
  }
}

function ring() {
  if (!ctx) return;
  void ctx.resume().catch(() => {});
  const now = ctx.currentTime + 0.02;
  burst(now, ctx);
  burst(now + 0.55, ctx);
}

export function startRing() {
  if (timer) return;
  try {
    ctx = new AudioContext();
  } catch {
    return;
  }
  ring();
  timer = setInterval(ring, 3000);
}

// The ringback tone plays while my outgoing direct call rings. It is a soft 425 Hz tone,
// 1 s on and 3 s off, like the European ringback. It has its own context, so it never stops the ring.
let backCtx: AudioContext | null = null;
let backTimer: ReturnType<typeof setInterval> | null = null;

function ringbackTone() {
  const ac = backCtx;
  if (!ac) return;
  void ac.resume().catch(() => {});
  const at = ac.currentTime + 0.02;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "sine";
  osc.frequency.value = 425;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.05, at + 0.08);
  gain.gain.setValueAtTime(0.05, at + 0.92);
  gain.gain.linearRampToValueAtTime(0, at + 1);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + 1.05);
}

export function startRingback() {
  if (backTimer) return;
  try {
    backCtx = new AudioContext();
  } catch {
    return;
  }
  ringbackTone();
  backTimer = setInterval(ringbackTone, 4000);
}

export function stopRingback() {
  if (backTimer) clearInterval(backTimer);
  backTimer = null;
  void backCtx?.close().catch(() => {});
  backCtx = null;
}

export function stopRing() {
  if (timer) clearInterval(timer);
  timer = null;
  void ctx?.close().catch(() => {});
  ctx = null;
}
