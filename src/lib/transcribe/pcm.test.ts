import { describe, expect, it } from "vitest";
import { Downsampler, PcmChunker, pcmToBase64, toMono } from "./pcm";

function sine(rate: number, secs: number, hz = 440, amp = 0.5): Float32Array {
  const n = Math.round(rate * secs);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / rate) * amp;
  return out;
}

describe("Downsampler", () => {
  it("turns 48 kHz into 16 kHz with the right length", () => {
    const d = new Downsampler(48_000);
    expect(d.process(sine(48_000, 1)).length).toBe(16_000);
  });

  it("gives the same samples for any chunk size", () => {
    const input = sine(44_100, 0.5);
    const whole = new Downsampler(44_100).process(input);
    const d = new Downsampler(44_100);
    const parts: number[] = [];
    for (let i = 0; i < input.length; i += 128) parts.push(...d.process(input.subarray(i, i + 128)));
    expect(parts).toEqual([...whole]);
  });

  it("keeps a low tone and its level", () => {
    const out = new Downsampler(48_000).process(sine(48_000, 0.1, 200, 0.5));
    const peak = Math.max(...out.map(Math.abs));
    expect(peak).toBeGreaterThan(0.48 * 32767);
    expect(peak).toBeLessThanOrEqual(0.5 * 32767 + 1);
  });

  it("clamps samples outside -1..1", () => {
    const out = new Downsampler(16_000).process(new Float32Array([2, -2, 0.5]));
    expect([...out]).toEqual([32767, -32767, 16384]);
  });
});

describe("toMono", () => {
  it("averages channels", () => {
    expect([...toMono([new Float32Array([1, 0]), new Float32Array([0, 1])])]).toEqual([0.5, 0.5]);
  });
});

describe("PcmChunker", () => {
  it("emits fixed chunks and a short rest", () => {
    const sizes: number[] = [];
    const c = new PcmChunker(3_200, (p) => sizes.push(p.length));
    c.push(new Int16Array(5_000));
    c.push(new Int16Array(2_000));
    c.flush();
    expect(sizes).toEqual([3_200, 3_200, 600]);
  });
});

describe("pcmToBase64", () => {
  it("writes little-endian bytes", () => {
    expect(pcmToBase64(new Int16Array([1, -2]))).toBe(btoa(String.fromCharCode(1, 0, 0xfe, 0xff)));
  });
});
