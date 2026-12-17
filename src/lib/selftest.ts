// Media self-test. It runs once at start when RUSTYEX_SELFTEST=1 is set.
// It opens the camera and the microphone for a few seconds and writes the results to ui.log.

import { invoke } from "@tauri-apps/api/core";

const log = (msg: string) => invoke("ui_log", { msg: "[selftest] " + msg }).catch(() => {});

export async function maybeRunSelftest(): Promise<void> {
  if (typeof window === "undefined" || !(window as any).__TAURI_INTERNALS__) return;
  let wanted = false;
  try { wanted = await invoke<boolean>("selftest_requested"); } catch { return; }
  if (!wanted) return;
  await log("start");
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    await log("devices " + JSON.stringify(devices.map((d) => ({ kind: d.kind, label: d.label }))));
  } catch (e) { await log("enumerate failed " + String(e)); }

  // Camera
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    const t = s.getVideoTracks()[0];
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = s;
    await video.play().catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
    const w = video.videoWidth, h = video.videoHeight;
    let bright = -1;
    if (w && h) {
      const c = document.createElement("canvas");
      c.width = 64; c.height = 36;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(video, 0, 0, 64, 36);
      const px = ctx.getImageData(0, 0, 64, 36).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i + 1] + px[i + 2];
      bright = Math.round(sum / (px.length / 4) / 3);
    }
    await log("camera ok label=" + t?.label + " state=" + t?.readyState + " size=" + w + "x" + h + " brightness=" + bright);
    s.getTracks().forEach((x) => x.stop());
  } catch (e) { await log("camera failed " + String(e)); }

  // Every microphone
  await testMic(null);
  await testSdkFile();
  await log("done");
}

/** Loads the SDK file that the user installed. The bundled build skips this. */
async function testSdkFile(): Promise<void> {
  const { SDK_BUNDLED } = await import("./calls/availability");
  if (SDK_BUNDLED) { await log("sdk bundled"); return; }
  try {
    const { loadWebexFromFile } = await import("./calls/sdkLoader");
    const factory = await loadWebexFromFile();
    await log("sdk file loaded version=" + (factory.version ?? "unknown"));
  } catch (e) { await log("sdk file failed " + String(e)); }
}

async function testMic(deviceId: string | null): Promise<void> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
    const t = s.getAudioTracks()[0];
    const ac = new AudioContext();
    await ac.resume().catch(() => {});
    const src = ac.createMediaStreamSource(s);
    const an = ac.createAnalyser();
    an.fftSize = 2048;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let peak = 0;
    const end = Date.now() + 3000;
    while (Date.now() < end) {
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      peak = Math.max(peak, Math.sqrt(sum / buf.length));
      await new Promise((r) => setTimeout(r, 50));
    }
    await log("mic ok label=" + t?.label + " state=" + t?.readyState + " muted=" + t?.muted + " ctx=" + ac.state + " rmsPeak=" + peak.toFixed(5));
    s.getTracks().forEach((x) => x.stop());
    await ac.close();
  } catch (e) { await log("mic failed " + String(e)); }
}
