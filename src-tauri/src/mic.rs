//! Records the microphone in Rust. Voice clips use it on Linux and Windows when the webview cannot record.
//! WebKitGTK offers getUserMedia and MediaRecorder only with media stream support and GStreamer.
//! WebView2 has both, so Windows needs the recorder only when the webview capture fails.
//!
//! A thread owns the cpal stream, because a stream may not move between threads on every host.
//! The pure helpers at the top run on every platform.

// Only the cpal recorder calls some helpers outside the tests.
#![cfg_attr(not(any(target_os = "linux", target_os = "windows")), allow(dead_code))]

use std::sync::Mutex;

/// The longest clip in seconds. It matches MAX_CLIP_SECONDS in src/lib/voice/clip.ts.
const MAX_SECONDS: usize = 600;
/// Clips are stored with about this sample rate. Speech needs no more.
const TARGET_RATE: u32 = 16_000;

/// Mixes interleaved frames down to one channel.
pub(crate) fn downmix(data: &[f32], channels: usize) -> impl Iterator<Item = f32> + '_ {
    let ch = channels.max(1);
    data.chunks(ch).map(move |f| f.iter().sum::<f32>() / f.len() as f32)
}

/// The integer step that brings `rate` closest to 16 kHz without going below it.
pub(crate) fn decimation(rate: u32) -> usize {
    (rate / TARGET_RATE).max(1) as usize
}

/// Averages every `step` samples into one. A short tail is averaged too.
pub(crate) fn decimate(samples: &[f32], step: usize) -> Vec<f32> {
    if step <= 1 {
        return samples.to_vec();
    }
    samples
        .chunks(step)
        .map(|c| c.iter().sum::<f32>() / c.len() as f32)
        .collect()
}

/// The loudness from 0 to 1 for the level meter. The root mean square is scaled up,
/// because speech rarely goes above a quarter of the full range.
pub(crate) fn level(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let rms = (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt();
    (rms * 4.0).clamp(0.0, 1.0)
}

/// A mono 16-bit PCM WAV file.
pub(crate) fn encode_wav(samples: &[f32], rate: u32) -> Vec<u8> {
    let data_len = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_len as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&rate.to_le_bytes());
    out.extend_from_slice(&(rate * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in samples {
        let v = (s.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// The recording functions of one platform.
trait Microphone {
    /// Starts a recording on the default input device.
    fn start() -> Result<Recording, String>;
}

/// A running recording. Dropping it stops the stream.
struct Recording {
    stop: std::sync::mpsc::Sender<()>,
    thread: Option<std::thread::JoinHandle<()>>,
    samples: std::sync::Arc<Mutex<Vec<f32>>>,
    /// The latest level as f32 bits.
    level: std::sync::Arc<std::sync::atomic::AtomicU32>,
    rate: u32,
}

impl Recording {
    fn level(&self) -> f32 {
        f32::from_bits(self.level.load(std::sync::atomic::Ordering::Relaxed))
    }

    /// Stops the stream and returns the clip as WAV.
    fn finish(mut self) -> Result<Vec<u8>, String> {
        self.halt();
        let samples = std::mem::take(&mut *self.samples.lock().map_err(|e| e.to_string())?);
        if samples.is_empty() {
            return Err("The recording is empty.".into());
        }
        let step = decimation(self.rate);
        Ok(encode_wav(&decimate(&samples, step), self.rate / step as u32))
    }

    fn halt(&mut self) {
        let _ = self.stop.send(());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Drop for Recording {
    fn drop(&mut self) {
        self.halt();
    }
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
struct Cpal;

#[cfg(any(target_os = "linux", target_os = "windows"))]
impl Microphone for Cpal {
    fn start() -> Result<Recording, String> {
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
        use std::sync::atomic::{AtomicU32, Ordering};
        use std::sync::{Arc, mpsc};

        #[cfg(target_os = "windows")]
        crate::audio::anchor_wasapi();
        let device = cpal::default_host()
            .default_input_device()
            .ok_or("No microphone found.")?;
        let supported = device.default_input_config().map_err(|e| e.to_string())?;
        let config = supported.config();
        let format = supported.sample_format();
        let rate = config.sample_rate;
        let channels = usize::from(config.channels);
        let max = MAX_SECONDS * rate as usize;
        let samples = Arc::new(Mutex::new(Vec::<f32>::new()));
        let level_bits = Arc::new(AtomicU32::new(0));
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();

        let (buf, lvl) = (samples.clone(), level_bits.clone());
        let thread = std::thread::Builder::new()
            .name("rustyex-mic".into())
            .spawn(move || {
                let push = move |mono: Vec<f32>| {
                    lvl.store(level(&mono).to_bits(), Ordering::Relaxed);
                    if let Ok(mut b) = buf.lock() {
                        let room = max.saturating_sub(b.len());
                        b.extend(mono.into_iter().take(room));
                    }
                };
                let err = |e: cpal::Error| tracing::warn!("microphone stream error: {e}");
                let stream = match format {
                    cpal::SampleFormat::F32 => device.build_input_stream::<f32, _, _>(
                        config,
                        move |d, _| push(downmix(d, channels).collect()),
                        err,
                        None,
                    ),
                    cpal::SampleFormat::I16 => device.build_input_stream::<i16, _, _>(
                        config,
                        move |d, _| {
                            let f: Vec<f32> = d.iter().map(|s| f32::from(*s) / 32768.0).collect();
                            push(downmix(&f, channels).collect())
                        },
                        err,
                        None,
                    ),
                    cpal::SampleFormat::I32 => device.build_input_stream::<i32, _, _>(
                        config,
                        move |d, _| {
                            let f: Vec<f32> =
                                d.iter().map(|s| *s as f32 / 2_147_483_648.0).collect();
                            push(downmix(&f, channels).collect())
                        },
                        err,
                        None,
                    ),
                    cpal::SampleFormat::U16 => device.build_input_stream::<u16, _, _>(
                        config,
                        move |d, _| {
                            let f: Vec<f32> =
                                d.iter().map(|s| (f32::from(*s) - 32768.0) / 32768.0).collect();
                            push(downmix(&f, channels).collect())
                        },
                        err,
                        None,
                    ),
                    other => {
                        let _ = ready_tx.send(Err(format!("The sample format {other:?} is not supported.")));
                        return;
                    }
                };
                let stream = match stream.map_err(|e| e.to_string()) {
                    Ok(s) => s,
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                        return;
                    }
                };
                if let Err(e) = stream.play() {
                    let _ = ready_tx.send(Err(e.to_string()));
                    return;
                }
                let _ = ready_tx.send(Ok(()));
                // Wait for stop. A dropped sender also ends the wait.
                let _ = stop_rx.recv();
                drop(stream);
            })
            .map_err(|e| e.to_string())?;
        let mut rec = Recording {
            stop: stop_tx,
            thread: Some(thread),
            samples,
            level: level_bits,
            rate,
        };
        match ready_rx.recv() {
            Ok(Ok(())) => Ok(rec),
            Ok(Err(e)) => {
                rec.halt();
                Err(e)
            }
            Err(_) => {
                rec.halt();
                Err("The microphone thread ended.".into())
            }
        }
    }
}

/// The platforms without a Rust recorder. macOS records in the webview.
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
struct NoMicrophone;

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
impl Microphone for NoMicrophone {
    fn start() -> Result<Recording, String> {
        Err("Recording in rustyex itself is only available on Linux and Windows.".into())
    }
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
type Platform = Cpal;
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
type Platform = NoMicrophone;

static ACTIVE: Mutex<Option<Recording>> = Mutex::new(None);

fn active() -> Result<std::sync::MutexGuard<'static, Option<Recording>>, String> {
    ACTIVE.lock().map_err(|e| e.to_string())
}

/// Starts a recording. A running recording is dropped first.
/// The lock is held throughout, so two starts or a start and a cancel do not interleave.
#[tauri::command]
pub async fn mic_start() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut slot = active()?;
        drop(slot.take());
        *slot = Some(Platform::start()?);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The loudness of the last buffer from 0 to 1. Returns 0 when nothing records.
#[tauri::command]
pub async fn mic_level() -> f32 {
    active()
        .ok()
        .and_then(|g| g.as_ref().map(Recording::level))
        .unwrap_or(0.0)
}

/// Stops the recording and returns the clip as WAV bytes.
#[tauri::command]
pub async fn mic_stop() -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let rec = active()?.take().ok_or("Nothing is recording.")?;
        rec.finish().map(tauri::ipc::Response::new)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stops the recording and drops the audio. Joining the thread runs off the main thread.
#[tauri::command]
pub async fn mic_cancel() {
    let _ = tauri::async_runtime::spawn_blocking(|| {
        let old = active().ok().and_then(|mut g| g.take());
        drop(old);
    })
    .await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downmix_averages_each_frame() {
        let d = [1.0, 0.0, 0.5, 0.5, -1.0, 1.0];
        assert_eq!(downmix(&d, 2).collect::<Vec<_>>(), vec![0.5, 0.5, 0.0]);
        assert_eq!(downmix(&d, 1).count(), 6);
        assert_eq!(downmix(&d, 0).count(), 6);
    }

    #[test]
    fn decimation_targets_16_khz() {
        assert_eq!(decimation(48_000), 3);
        assert_eq!(decimation(44_100), 2);
        assert_eq!(decimation(16_000), 1);
        assert_eq!(decimation(8_000), 1);
        assert_eq!(decimate(&[1.0, 3.0, 5.0, 7.0, 9.0], 2), vec![2.0, 6.0, 9.0]);
        assert_eq!(decimate(&[1.0, 2.0], 1), vec![1.0, 2.0]);
    }

    #[test]
    fn level_is_clamped() {
        assert_eq!(level(&[]), 0.0);
        assert_eq!(level(&[0.0; 8]), 0.0);
        assert_eq!(level(&[1.0, -1.0]), 1.0);
        let quiet = level(&[0.05, -0.05]);
        assert!(quiet > 0.19 && quiet < 0.21);
    }

    #[test]
    fn wav_header_is_valid() {
        let w = encode_wav(&[0.0, 1.0, -1.0, 2.0], 16_000);
        assert_eq!(w.len(), 44 + 8);
        assert_eq!(&w[0..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(w[4..8].try_into().unwrap()), 36 + 8);
        assert_eq!(&w[8..16], b"WAVEfmt ");
        assert_eq!(u32::from_le_bytes(w[24..28].try_into().unwrap()), 16_000);
        assert_eq!(u32::from_le_bytes(w[40..44].try_into().unwrap()), 8);
        assert_eq!(i16::from_le_bytes([w[46], w[47]]), i16::MAX);
        assert_eq!(i16::from_le_bytes([w[48], w[49]]), -i16::MAX);
        assert_eq!(i16::from_le_bytes([w[50], w[51]]), i16::MAX);
    }

    #[test]
    fn idle_level_is_zero() {
        assert_eq!(tauri::async_runtime::block_on(mic_level()), 0.0);
    }
}
