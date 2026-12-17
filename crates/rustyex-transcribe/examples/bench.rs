//! Benchmark of the Parakeet engine on WAV files. Runs outside the app.
//!
//! cargo run --release -p rustyex-transcribe --example bench -- MODEL_DIR a.wav b.wav
//! cargo run --release -p rustyex-transcribe --example bench -- --session MODEL_DIR a.wav
//! cargo run --release -p rustyex-transcribe --example bench -- --pcm in.wav out.pcm
//!
//! --session feeds 200 ms chunks through the segmenter and the session worker.
//! --pcm writes the raw 16 kHz s16le samples of a WAV file, for the Swift helper.

use rustyex_transcribe::{Engine, ParakeetEngine, SegmenterConfig, Session, Source};
use std::path::PathBuf;
use std::time::Instant;

fn read_wav(path: &str) -> Vec<i16> {
    let mut r = hound::WavReader::open(path).expect("open wav");
    let spec = r.spec();
    assert_eq!(spec.sample_rate, 16_000, "need 16 kHz");
    assert_eq!(spec.channels, 1, "need mono");
    r.samples::<i16>().map(|s| s.expect("sample")).collect()
}

/// Resident memory of this process in MB, read with ps.
fn rss_mb() -> u64 {
    let out = std::process::Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .expect("run ps");
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<u64>()
        .unwrap_or(0)
        / 1024
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("--pcm") => {
            let pcm = read_wav(&args[1]);
            let bytes: Vec<u8> = pcm.iter().flat_map(|s| s.to_le_bytes()).collect();
            std::fs::write(&args[2], &bytes).expect("write pcm");
            println!("{} samples, {} bytes", pcm.len(), bytes.len());
        }
        Some("--memory") => {
            // Runs two sessions in a row and prints the resident memory before, during and after each.
            let dir = PathBuf::from(&args[1]);
            let pcm = read_wav(&args[2]);
            println!("start: {} MB", rss_mb());
            for round in 1..=2 {
                let d = dir.clone();
                let s = Session::start(
                    SegmenterConfig::default(),
                    move || Ok(Box::new(ParakeetEngine::load(&d)?) as Box<dyn Engine>),
                    |_| {},
                );
                for c in pcm.chunks(3_200) {
                    s.push(Source::Remote, "Speaker", c.to_vec());
                }
                std::thread::sleep(std::time::Duration::from_secs(3));
                println!("session {round} running: {} MB", rss_mb());
                let lines = s.finish();
                std::thread::sleep(std::time::Duration::from_secs(2));
                if std::env::var_os("BENCH_PAUSE").is_some() {
                    std::thread::sleep(std::time::Duration::from_secs(15));
                }
                println!(
                    "session {round} stopped, {} lines: {} MB",
                    lines.len(),
                    rss_mb()
                );
            }
        }
        Some("--session") => {
            let dir = PathBuf::from(&args[1]);
            for wav in &args[2..] {
                let pcm = read_wav(wav);
                let t = Instant::now();
                let d = dir.clone();
                let s = Session::start(
                    SegmenterConfig::default(),
                    move || Ok(Box::new(ParakeetEngine::load(&d)?) as Box<dyn Engine>),
                    |_| {},
                );
                for c in pcm.chunks(3_200) {
                    s.push(Source::Remote, "Speaker", c.to_vec());
                }
                let lines = s.finish();
                println!(
                    "{wav}: {} lines in {:.2} s",
                    lines.len(),
                    t.elapsed().as_secs_f64()
                );
                for l in lines {
                    println!("  [{:.2}-{:.2}] {}", l.start, l.end, l.text);
                }
            }
        }
        Some(dir) => {
            let t = Instant::now();
            let mut engine = ParakeetEngine::load(&PathBuf::from(dir)).expect("load model");
            println!("load: {:.2} s", t.elapsed().as_secs_f64());
            for wav in &args[1..] {
                let samples = rustyex_transcribe::pcm_to_f32(&read_wav(wav));
                let secs = samples.len() as f64 / 16_000.0;
                let t = Instant::now();
                let text = engine.transcribe(&samples).expect("transcribe");
                let took = t.elapsed().as_secs_f64();
                println!(
                    "{wav}: audio {secs:.2} s, wall {took:.2} s, RTF {:.3}, {:.1}x real time",
                    took / secs,
                    secs / took
                );
                println!("  {text}");
            }
        }
        None => eprintln!(
            "usage: bench MODEL_DIR a.wav ... | --session MODEL_DIR a.wav | --pcm in.wav out.pcm"
        ),
    }
}
