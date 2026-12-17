//! A transcription session. A worker thread runs the segmenter and the engine.

use crate::segmenter::{Segment, Segmenter, SegmenterConfig, Source};
use crate::{Engine, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::mpsc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// One transcribed segment. Times are seconds since the session start.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub start: f64,
    pub end: f64,
    pub speaker: String,
    pub source: Source,
    pub text: String,
}

/// What the worker reports.
#[derive(Debug, Clone, PartialEq)]
pub enum SessionEvent {
    /// The engine is loaded.
    Ready,
    Line(Line),
    Error(String),
}

enum Msg {
    Pcm {
        source: Source,
        speaker: String,
        pcm: Vec<i16>,
        at: u64,
    },
    Stop,
}

/// Feeds PCM chunks to a worker thread. Call [`Session::finish`] to get all lines.
pub struct Session {
    tx: mpsc::Sender<Msg>,
    worker: Option<JoinHandle<Vec<Line>>>,
    started: Instant,
}

impl Session {
    /// Starts the worker. `load` runs on the worker thread, so a slow model load does not block the caller.
    /// `on_event` also runs on the worker thread.
    pub fn start<L, F>(config: SegmenterConfig, load: L, on_event: F) -> Self
    where
        L: FnOnce() -> Result<Box<dyn Engine>> + Send + 'static,
        F: Fn(SessionEvent) + Send + 'static,
    {
        let (tx, rx) = mpsc::channel();
        let worker = std::thread::Builder::new()
            .name("transcribe".into())
            .spawn(move || work(config, load, on_event, rx))
            .expect("spawn transcribe thread");
        Self {
            tx,
            worker: Some(worker),
            started: Instant::now(),
        }
    }

    /// Adds a chunk captured now.
    pub fn push(&self, source: Source, speaker: &str, pcm: Vec<i16>) {
        let elapsed = self.started.elapsed().as_secs_f64();
        // The chunk ends now, so it started its own length earlier.
        let at = (elapsed * crate::SAMPLE_RATE as f64) as u64;
        self.push_at(source, speaker, pcm.len() as u64, pcm, at);
    }

    fn push_at(&self, source: Source, speaker: &str, len: u64, pcm: Vec<i16>, end: u64) {
        let _ = self.tx.send(Msg::Pcm {
            source,
            speaker: speaker.to_string(),
            pcm,
            at: end.saturating_sub(len),
        });
    }

    /// Time since the session start.
    pub fn elapsed(&self) -> Duration {
        self.started.elapsed()
    }

    /// Stops the session, transcribes what is left and returns all lines in time order.
    /// This blocks until the worker is done.
    pub fn finish(mut self) -> Vec<Line> {
        let _ = self.tx.send(Msg::Stop);
        let mut lines = self
            .worker
            .take()
            .and_then(|w| w.join().ok())
            .unwrap_or_default();
        // The worker dropped the engine. Give its memory back to the system.
        crate::release_memory();
        lines.sort_by(|a, b| a.start.total_cmp(&b.start));
        lines
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.tx.send(Msg::Stop);
    }
}

/// Lower case letters and digits of a word. Punctuation does not count.
fn norm(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// Drops the first word of `next` when it repeats `prev_last`, the last word of the previous segment.
/// The engine often hears a word twice when a forced cut splits the audio inside it.
pub fn drop_repeated_word(prev_last: &str, next: &str) -> String {
    let next = next.trim_start();
    let Some(first) = next.split_whitespace().next() else {
        return next.to_string();
    };
    let key = norm(prev_last);
    if key.is_empty() || norm(first) != key {
        return next.to_string();
    }
    next[first.len()..].trim_start().to_string()
}

fn work<L, F>(config: SegmenterConfig, load: L, on_event: F, rx: mpsc::Receiver<Msg>) -> Vec<Line>
where
    L: FnOnce() -> Result<Box<dyn Engine>>,
    F: Fn(SessionEvent),
{
    let t0 = Instant::now();
    let mut engine = match load() {
        Ok(e) => e,
        Err(e) => {
            tracing::warn!("transcribe: engine load failed");
            on_event(SessionEvent::Error(e.to_string()));
            // Drain the queue so senders never block on a full buffer.
            while let Ok(Msg::Pcm { .. }) = rx.recv() {}
            return Vec::new();
        }
    };
    tracing::info!(
        "transcribe: engine {} loaded in {} ms",
        engine.id(),
        t0.elapsed().as_millis()
    );
    on_event(SessionEvent::Ready);

    let mut seg = Segmenter::new(config);
    let mut lines = Vec::new();
    // Per source: end sample and last word of a segment that ended at the length limit.
    let mut tails: HashMap<Source, (u64, String)> = HashMap::new();
    let mut run = |segments: Vec<Segment>, lines: &mut Vec<Line>| {
        for s in segments {
            let tail = tails.remove(&s.source);
            let t = Instant::now();
            match engine.transcribe(&s.samples) {
                Ok(text) => {
                    tracing::debug!(
                        "transcribe: segment of {} samples in {} ms, {} chars",
                        s.samples.len(),
                        t.elapsed().as_millis(),
                        text.chars().count()
                    );
                    let text = match tail {
                        Some((end, word)) if end == s.start => drop_repeated_word(&word, &text),
                        _ => text,
                    };
                    if s.forced {
                        let end = s.start + s.samples.len() as u64;
                        let last = text.split_whitespace().last().unwrap_or("").to_string();
                        tails.insert(s.source, (end, last));
                    }
                    if text.is_empty() {
                        continue;
                    }
                    let line = Line {
                        start: s.start_secs(),
                        end: s.end_secs(),
                        speaker: s.speaker,
                        source: s.source,
                        text,
                    };
                    on_event(SessionEvent::Line(line.clone()));
                    lines.push(line);
                }
                Err(e) => {
                    tracing::warn!("transcribe: segment of {} samples failed", s.samples.len());
                    on_event(SessionEvent::Error(e.to_string()));
                }
            }
        }
    };
    // Stop and a closed channel both end the loop.
    while let Ok(Msg::Pcm {
        source,
        speaker,
        pcm,
        at,
    }) = rx.recv()
    {
        let segments = seg.push(source, &speaker, &pcm, at);
        run(segments, &mut lines);
    }
    run(seg.flush(), &mut lines);
    tracing::info!(
        "transcribe: session ended after {} s with {} lines",
        t0.elapsed().as_secs(),
        lines.len()
    );
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    /// Returns the segment length as text, so tests need no model.
    struct FakeEngine;

    impl Engine for FakeEngine {
        fn id(&self) -> &'static str {
            "fake"
        }
        fn transcribe(&mut self, samples: &[f32]) -> Result<String> {
            Ok(format!("{} samples", samples.len()))
        }
    }

    fn tone(n: usize) -> Vec<i16> {
        (0..n)
            .map(|i| if i % 20 < 10 { 8_000 } else { -8_000 })
            .collect()
    }

    #[test]
    fn lines_come_as_events_and_from_finish() {
        let events = Arc::new(Mutex::new(Vec::new()));
        let ev = events.clone();
        let s = Session::start(
            SegmenterConfig::default(),
            || Ok(Box::new(FakeEngine) as Box<dyn Engine>),
            move |e| ev.lock().unwrap().push(e),
        );
        s.push_at(Source::Remote, "Priya", 16_000, tone(16_000), 16_000);
        s.push_at(Source::Remote, "Jonas", 16_000, tone(16_000), 32_000);
        s.push_at(Source::Me, "Alex", 8_000, tone(8_000), 40_000);
        let lines = s.finish();
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].speaker, "Priya");
        assert_eq!(lines[0].text, "16000 samples");
        assert_eq!(lines[1].speaker, "Jonas");
        assert!((lines[1].start - 1.0).abs() < 1e-9);
        assert_eq!(lines[2].source, Source::Me);
        assert!((lines[2].start - 2.0).abs() < 1e-9);
        let events = events.lock().unwrap();
        assert_eq!(events[0], SessionEvent::Ready);
        assert_eq!(
            events
                .iter()
                .filter(|e| matches!(e, SessionEvent::Line(_)))
                .count(),
            3
        );
    }

    #[test]
    fn a_failed_load_reports_an_error() {
        let events = Arc::new(Mutex::new(Vec::new()));
        let ev = events.clone();
        let s = Session::start(
            SegmenterConfig::default(),
            || Err(crate::Error::ModelMissing),
            move |e| ev.lock().unwrap().push(e),
        );
        s.push(Source::Me, "Alex", tone(3_200));
        assert!(s.finish().is_empty());
        assert!(matches!(events.lock().unwrap()[0], SessionEvent::Error(_)));
    }

    #[test]
    fn repeated_word_is_dropped() {
        assert_eq!(
            drop_repeated_word("plan.", "Plan for the week."),
            "for the week."
        );
        assert_eq!(drop_repeated_word("Migration", "migration, then"), "then");
        assert_eq!(
            drop_repeated_word("decide.", "Side on the migration"),
            "Side on the migration"
        );
        assert_eq!(drop_repeated_word("", "Hello there"), "Hello there");
        assert_eq!(drop_repeated_word("...", "... ok"), "... ok");
        assert_eq!(drop_repeated_word("yes", "Yes"), "");
    }

    /// Answers with fixed texts in turn.
    struct ScriptEngine(Vec<&'static str>);

    impl Engine for ScriptEngine {
        fn id(&self) -> &'static str {
            "script"
        }
        fn transcribe(&mut self, _: &[f32]) -> Result<String> {
            Ok(if self.0.is_empty() {
                String::new()
            } else {
                self.0.remove(0).to_string()
            })
        }
    }

    #[test]
    fn a_forced_cut_drops_the_repeated_word() {
        let s = Session::start(
            SegmenterConfig::default(),
            || {
                Ok(Box::new(ScriptEngine(vec![
                    "We review the plan.",
                    "Plan for the week.",
                ])) as Box<dyn Engine>)
            },
            |_| {},
        );
        // 25 s of speech without a pause. The segmenter must cut near 20 s.
        s.push_at(Source::Remote, "Priya", 400_000, tone(400_000), 400_000);
        let lines = s.finish();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].text, "We review the plan.");
        assert_eq!(lines[1].text, "for the week.");
    }

    #[test]
    fn a_pause_cut_keeps_a_repeated_word() {
        let s = Session::start(
            SegmenterConfig::default(),
            || Ok(Box::new(ScriptEngine(vec!["Yes.", "Yes, agreed."])) as Box<dyn Engine>),
            |_| {},
        );
        let mut pcm = tone(16_000);
        pcm.extend(vec![0; 32_000]);
        pcm.extend(tone(16_000));
        s.push_at(
            Source::Me,
            "Alex",
            pcm.len() as u64,
            pcm.clone(),
            pcm.len() as u64,
        );
        let lines = s.finish();
        assert_eq!(lines[1].text, "Yes, agreed.");
    }

    #[test]
    fn line_serializes_for_the_ui() {
        let l = Line {
            start: 1.0,
            end: 2.5,
            speaker: "Priya".into(),
            source: Source::Remote,
            text: "Hi".into(),
        };
        let v = serde_json::to_value(&l).unwrap();
        assert_eq!(v["source"], "remote");
        assert_eq!(v["end"], 2.5);
    }
}
