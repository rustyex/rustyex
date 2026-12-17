// AudioWorklet processor for transcription. Plain JS, because the worklet loads as a file.
// It mixes the input to mono and posts batches of float samples at the context rate.
// The main thread downsamples them. See capture.ts.

const BATCH = 4096;

class RustyexPcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BATCH);
    this.fill = 0;
    this.port.onmessage = (e) => {
      if (e.data === "flush" && this.fill > 0) {
        this.port.postMessage(this.buf.slice(0, this.fill));
        this.fill = 0;
      }
    };
  }

  process(inputs) {
    const chans = inputs[0];
    if (!chans || chans.length === 0) return true;
    const n = chans[0].length;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let c = 0; c < chans.length; c++) v += chans[c][i];
      this.buf[this.fill++] = v / chans.length;
      if (this.fill === BATCH) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(BATCH);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor("rustyex-pcm-tap", RustyexPcmTap);
