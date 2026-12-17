// Pure PCM helpers for transcription. No browser audio APIs here, so tests run in Node.

export const TARGET_RATE = 16_000;

/**
 * Converts float samples at any rate to 16 kHz signed 16-bit samples.
 * Each output sample is the mean of the input samples in its time window. This also filters aliasing a little.
 * The state carries over between calls, so chunk borders add no clicks.
 */
export class Downsampler {
  private readonly inRate: number;
  private readonly outRate: number;
  private carry: Float32Array = new Float32Array(0);
  /** Output samples so far. */
  private k = 0;
  /** Input samples dropped from the carry so far. */
  private dropped = 0;

  constructor(inRate: number, outRate = TARGET_RATE) {
    if (!Number.isInteger(inRate) || !Number.isInteger(outRate) || inRate <= 0 || outRate <= 0) throw new Error("invalid sample rate");
    this.inRate = inRate;
    this.outRate = outRate;
  }

  /** Index of the first input sample of output sample `k`. Integer math, so chunk sizes do not change the result. */
  private edge(k: number): number {
    return Math.floor((k * this.inRate) / this.outRate) - this.dropped;
  }

  process(input: Float32Array): Int16Array {
    const buf = new Float32Array(this.carry.length + input.length);
    buf.set(this.carry);
    buf.set(input, this.carry.length);
    const out: number[] = [];
    for (;;) {
      const a = this.edge(this.k);
      const b = Math.max(a + 1, this.edge(this.k + 1));
      if (b > buf.length) break;
      let sum = 0;
      for (let i = a; i < b; i++) sum += buf[i];
      out.push(toS16(sum / (b - a)));
      this.k++;
    }
    const keep = Math.min(this.edge(this.k), buf.length);
    this.carry = buf.slice(keep);
    this.dropped += keep;
    return Int16Array.from(out);
  }
}

function toS16(v: number): number {
  const c = v > 1 ? 1 : v < -1 ? -1 : v;
  return Math.round(c * 32767);
}

/** Mixes the channels of one render quantum to mono. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0].slice();
  const n = channels[0]?.length ?? 0;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

/** Collects samples and calls `onChunk` with chunks of exactly `size` samples. */
export class PcmChunker {
  private buf: Int16Array;
  private fill = 0;

  constructor(private readonly size: number, private readonly onChunk: (pcm: Int16Array) => void) {
    this.buf = new Int16Array(size);
  }

  push(pcm: Int16Array) {
    let i = 0;
    while (i < pcm.length) {
      const take = Math.min(this.size - this.fill, pcm.length - i);
      this.buf.set(pcm.subarray(i, i + take), this.fill);
      this.fill += take;
      i += take;
      if (this.fill === this.size) {
        this.onChunk(this.buf);
        this.buf = new Int16Array(this.size);
        this.fill = 0;
      }
    }
  }

  /** Sends the rest as a shorter chunk. */
  flush() {
    if (this.fill > 0) this.onChunk(this.buf.slice(0, this.fill));
    this.buf = new Int16Array(this.size);
    this.fill = 0;
  }
}

/** Little-endian bytes of the samples as base64. */
export function pcmToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i++) view.setInt16(i * 2, pcm[i], true);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
