// Captures a MediaStream as 16 kHz mono s16le PCM for transcription.
// The AudioWorklet in pcm-worklet.js taps the audio. This file downsamples and cuts chunks.

import { Downsampler, PcmChunker, TARGET_RATE } from "./pcm";

export interface PcmCapture {
  /** The sample rate of the audio context. */
  readonly inputRate: number;
  /** Stops the capture. The last short chunk goes to the callback first. */
  stop(): Promise<void>;
}

export interface CaptureOptions {
  /** Chunk length in milliseconds. Default 200. */
  chunkMs?: number;
}

/**
 * Starts to capture `stream`. `onChunk` gets chunks of 16 kHz mono signed 16-bit samples of about 200 ms.
 * The stream itself is not stopped by `stop()`. The caller owns it.
 */
export async function capturePcm(stream: MediaStream, onChunk: (pcm: Int16Array) => void, opts: CaptureOptions = {}): Promise<PcmCapture> {
  if (stream.getAudioTracks().length === 0) throw new Error("the stream has no audio track");
  const ctx = new AudioContext();
  try {
    // "?no-inline" keeps the worklet a separate file. A data: URL would break the app CSP.
    await ctx.audioWorklet.addModule(new URL("./pcm-worklet.js?no-inline", import.meta.url));
    // resume() waits for a user gesture in some browsers. Do not block on it.
    if (ctx.state === "suspended") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
  } catch (e) {
    void ctx.close();
    throw e;
  }
  const size = Math.round((TARGET_RATE * (opts.chunkMs ?? 200)) / 1000);
  const down = new Downsampler(ctx.sampleRate, TARGET_RATE);
  const chunker = new PcmChunker(size, onChunk);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "rustyex-pcm-tap", { numberOfInputs: 1, numberOfOutputs: 1, channelCountMode: "explicit", channelCount: 2 });
  // WebKit runs a node only when it leads to the destination. A muted gain keeps it running without sound.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.port.onmessage = (e: MessageEvent<Float32Array>) => chunker.push(down.process(e.data));
  src.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);

  let stopped = false;
  return {
    inputRate: ctx.sampleRate,
    async stop() {
      if (stopped) return;
      stopped = true;
      // Ask the worklet for its partial batch and give it a moment to arrive.
      node.port.postMessage("flush");
      await new Promise((r) => setTimeout(r, 50));
      node.port.onmessage = null;
      src.disconnect();
      node.disconnect();
      mute.disconnect();
      chunker.flush();
      await ctx.close();
    },
  };
}
