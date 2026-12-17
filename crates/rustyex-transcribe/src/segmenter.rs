//! Cuts a PCM stream into segments for the engine.
//!
//! Each source has its own buffer, so interleaved chunks of "me" and "remote" never mix.
//! A segment ends at a pause, at a speaker change, at a jump in time, or at the length limit.
//! Silence detection uses the RMS energy of 30 ms frames.

use serde::{Deserialize, Serialize};

/// Where the audio comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// The local microphone.
    Me,
    /// The mixed audio of the other participants.
    Remote,
}

impl Source {
    fn index(self) -> usize {
        match self {
            Source::Me => 0,
            Source::Remote => 1,
        }
    }
}

/// Limits of the segmenter, in samples at 16 kHz.
#[derive(Debug, Clone)]
pub struct SegmenterConfig {
    /// Samples per analysis frame.
    pub frame_samples: usize,
    /// A frame with an RMS above this value counts as speech. Samples are in -1..1.
    pub silence_rms: f32,
    /// Silence of this length after speech ends a segment.
    pub pause_samples: usize,
    /// A segment never gets longer than this.
    pub max_samples: usize,
    /// A segment with less speech than this is dropped.
    pub min_speech_samples: usize,
    /// Silence kept before the first speech and after the last speech of a segment.
    pub margin_samples: usize,
    /// A chunk that starts later than this after the end of the previous chunk starts a new segment.
    pub gap_samples: u64,
}

impl Default for SegmenterConfig {
    fn default() -> Self {
        Self {
            frame_samples: 480,
            silence_rms: 0.01,
            pause_samples: 11_200,
            max_samples: 20 * 16_000,
            min_speech_samples: 4_000,
            margin_samples: 4_800,
            gap_samples: 16_000,
        }
    }
}

/// A piece of audio of one source and one speaker.
#[derive(Debug, Clone, PartialEq)]
pub struct Segment {
    pub source: Source,
    pub speaker: String,
    /// Index of the first sample since the session start.
    pub start: u64,
    /// Samples in -1..1.
    pub samples: Vec<f32>,
    /// True when the segment ended at the length limit and the speech goes on in the next one.
    pub forced: bool,
}

impl Segment {
    pub fn start_secs(&self) -> f64 {
        self.start as f64 / crate::SAMPLE_RATE as f64
    }

    pub fn end_secs(&self) -> f64 {
        (self.start + self.samples.len() as u64) as f64 / crate::SAMPLE_RATE as f64
    }
}

#[derive(Default)]
struct Track {
    started: bool,
    /// Index of the next incoming sample.
    cursor: u64,
    /// Samples that were classified, starting at `buf_start`.
    buf: Vec<f32>,
    buf_start: u64,
    speaker: String,
    /// Speech samples in `buf`.
    voiced: usize,
    /// Silence samples at the end of `buf` after the last speech.
    silence_run: usize,
    /// A partial frame that waits for more samples.
    frame: Vec<f32>,
}

impl Track {
    fn has_audio(&self) -> bool {
        !self.buf.is_empty() || !self.frame.is_empty()
    }

    /// Moves the partial frame into the buffer without a speech decision.
    fn take_partial_frame(&mut self) {
        let n = self.frame.len();
        self.buf.append(&mut self.frame);
        if self.voiced > 0 {
            self.silence_run += n;
        }
    }

    /// Ends the current segment. Returns it when it has enough speech.
    fn cut(&mut self, source: Source, cfg: &SegmenterConfig) -> Option<Segment> {
        let next_start = self.buf_start + self.buf.len() as u64;
        let keep = self.voiced >= cfg.min_speech_samples;
        let trailing = self.silence_run.saturating_sub(cfg.margin_samples);
        let mut samples = std::mem::take(&mut self.buf);
        let start = self.buf_start;
        self.buf_start = next_start;
        self.voiced = 0;
        self.silence_run = 0;
        if !keep {
            return None;
        }
        samples.truncate(samples.len() - trailing.min(samples.len()));
        Some(Segment {
            source,
            speaker: self.speaker.clone(),
            start,
            samples,
            forced: false,
        })
    }

    fn process_frame(&mut self, source: Source, cfg: &SegmenterConfig, out: &mut Vec<Segment>) {
        let frame = std::mem::take(&mut self.frame);
        let rms = (frame.iter().map(|s| s * s).sum::<f32>() / frame.len().max(1) as f32).sqrt();
        let speech = rms > cfg.silence_rms;
        let n = frame.len();
        self.buf.extend_from_slice(&frame);
        self.frame = frame;
        self.frame.clear();
        if speech {
            self.voiced += n;
            self.silence_run = 0;
        } else if self.voiced == 0 {
            // No speech yet. Keep only a short margin of silence before it.
            if self.buf.len() > cfg.margin_samples {
                let drop = self.buf.len() - cfg.margin_samples;
                self.buf.drain(..drop);
                self.buf_start += drop as u64;
            }
        } else {
            self.silence_run += n;
            if self.silence_run >= cfg.pause_samples {
                out.extend(self.cut(source, cfg));
                return;
            }
        }
        if self.buf.len() >= cfg.max_samples {
            out.extend(self.cut_at_quietest(source, cfg));
        }
    }

    /// Ends a segment at the length limit. The cut goes into the quietest frame of the last 2 s,
    /// so it rarely splits a word. The rest stays in the buffer for the next segment.
    fn cut_at_quietest(&mut self, source: Source, cfg: &SegmenterConfig) -> Option<Segment> {
        let n = cfg.frame_samples.max(1);
        let len = self.buf.len();
        let window = (2 * crate::SAMPLE_RATE as usize).min(len / 2);
        let rms = |s: &[f32]| (s.iter().map(|v| v * v).sum::<f32>() / s.len() as f32).sqrt();
        let mut best: Option<(f32, usize)> = None;
        let mut end = len;
        while end >= n && len - end + n <= window {
            let r = rms(&self.buf[end - n..end]);
            if best.is_none_or(|(b, _)| r < b) {
                best = Some((r, end - n));
            }
            end -= n;
        }
        let Some((_, frame_start)) = best else {
            return self.cut(source, cfg);
        };
        let split = frame_start + n / 2;
        let rest = self.buf.split_off(split);
        let seg = self.cut(source, cfg).map(|s| Segment { forced: true, ..s });
        // `cut` moved buf_start past the cut part. Classify the rest again by frames.
        self.voiced = 0;
        self.silence_run = 0;
        for f in rest.chunks(n) {
            if rms(f) > cfg.silence_rms {
                self.voiced += f.len();
                self.silence_run = 0;
            } else if self.voiced > 0 {
                self.silence_run += f.len();
            }
        }
        self.buf = rest;
        seg
    }
}

/// Cuts PCM of two sources into segments.
pub struct Segmenter {
    cfg: SegmenterConfig,
    tracks: [Track; 2],
}

impl Segmenter {
    pub fn new(cfg: SegmenterConfig) -> Self {
        Self {
            cfg,
            tracks: [Track::default(), Track::default()],
        }
    }

    /// Adds a chunk of PCM. `at` is the sample index since the session start when the chunk was captured.
    /// The first chunk of a source sets its start time. Later chunks follow on without a gap,
    /// unless `at` lies more than `gap_samples` ahead. Returns the segments that ended.
    pub fn push(&mut self, source: Source, speaker: &str, pcm: &[i16], at: u64) -> Vec<Segment> {
        let cfg = &self.cfg;
        let t = &mut self.tracks[source.index()];
        let mut out = Vec::new();
        if !t.started {
            t.started = true;
            t.cursor = at;
            t.buf_start = at;
            t.speaker = speaker.to_string();
        } else if at > t.cursor + cfg.gap_samples {
            t.take_partial_frame();
            out.extend(t.cut(source, cfg));
            t.cursor = at;
            t.buf_start = at;
        }
        if t.speaker != speaker {
            if t.has_audio() {
                t.take_partial_frame();
                out.extend(t.cut(source, cfg));
            }
            t.speaker = speaker.to_string();
        }
        for &s in pcm {
            t.frame.push(s as f32 / 32768.0);
            t.cursor += 1;
            if t.frame.len() == cfg.frame_samples {
                t.process_frame(source, cfg, &mut out);
            }
        }
        out
    }

    /// Ends all open segments. Call this when the session stops.
    pub fn flush(&mut self) -> Vec<Segment> {
        let mut out = Vec::new();
        for source in [Source::Me, Source::Remote] {
            let t = &mut self.tracks[source.index()];
            t.take_partial_frame();
            out.extend(t.cut(source, &self.cfg));
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SR: usize = 16_000;

    fn tone(secs: f32) -> Vec<i16> {
        let n = (secs * SR as f32) as usize;
        (0..n)
            .map(|i| {
                ((i as f32 * 220.0 * std::f32::consts::TAU / SR as f32).sin() * 9_000.0) as i16
            })
            .collect()
    }

    fn silence(secs: f32) -> Vec<i16> {
        vec![0; (secs * SR as f32) as usize]
    }

    fn cat(parts: &[Vec<i16>]) -> Vec<i16> {
        parts.concat()
    }

    fn run(
        seg: &mut Segmenter,
        source: Source,
        speaker: &str,
        pcm: &[i16],
        at: u64,
    ) -> Vec<Segment> {
        let mut out = seg.push(source, speaker, pcm, at);
        out.extend(seg.flush());
        out
    }

    #[test]
    fn silence_gives_no_segments() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        assert!(run(&mut seg, Source::Me, "Me", &silence(5.0), 0).is_empty());
    }

    #[test]
    fn a_pause_cuts_two_segments() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let pcm = cat(&[
            silence(1.0),
            tone(1.0),
            silence(1.5),
            tone(2.0),
            silence(0.2),
        ]);
        let out = run(&mut seg, Source::Remote, "Priya", &pcm, 0);
        assert_eq!(out.len(), 2, "{out:?}");
        // Speech starts at 1.0 s. The segment keeps 0.3 s of silence before it.
        assert!(
            (out[0].start_secs() - 0.7).abs() < 0.04,
            "{}",
            out[0].start_secs()
        );
        assert!(
            (out[0].end_secs() - 2.3).abs() < 0.04,
            "{}",
            out[0].end_secs()
        );
        assert!(out[1].start_secs() > 2.3 && out[1].start_secs() < 3.5);
        assert!(
            (out[1].end_secs() - 5.7).abs() < 0.04,
            "{}",
            out[1].end_secs()
        );
        assert!(
            out.iter()
                .all(|s| s.speaker == "Priya" && s.source == Source::Remote)
        );
    }

    #[test]
    fn a_short_pause_does_not_cut() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let pcm = cat(&[tone(1.0), silence(0.4), tone(1.0)]);
        assert_eq!(run(&mut seg, Source::Me, "Me", &pcm, 0).len(), 1);
    }

    #[test]
    fn long_speech_is_cut_at_twenty_seconds() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let out = run(&mut seg, Source::Me, "Me", &tone(45.0), 0);
        assert_eq!(out.len(), 3);
        // Even speech has no quiet frame, so the cut falls near the limit.
        for s in &out[..2] {
            assert!(s.samples.len() >= 18 * SR && s.samples.len() <= 20 * SR + 480);
        }
        assert_eq!(out.iter().map(|s| s.samples.len()).sum::<usize>(), 45 * SR);
        assert_eq!(out[1].start, out[0].samples.len() as u64);
        assert_eq!(out[2].start, out[1].start + out[1].samples.len() as u64);
    }

    #[test]
    fn the_length_cut_prefers_a_quiet_moment() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        // A soft dip of 0.1 s at 18.9 s. It is too short to count as a pause.
        let quiet: Vec<i16> = tone(0.1).iter().map(|s| s / 20).collect();
        let pcm = cat(&[tone(18.9), quiet, tone(6.0)]);
        let out = run(&mut seg, Source::Me, "Me", &pcm, 0);
        assert_eq!(out.len(), 2);
        let cut = out[0].end_secs();
        assert!((18.9..19.0).contains(&cut), "{cut}");
        assert_eq!(out[1].start, out[0].samples.len() as u64);
        assert_eq!(
            out.iter().map(|s| s.samples.len()).sum::<usize>(),
            pcm.len()
        );
    }

    #[test]
    fn a_speaker_change_cuts_the_segment() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let mut out = seg.push(Source::Remote, "Priya", &tone(2.0), 0);
        assert!(out.is_empty());
        out.extend(seg.push(Source::Remote, "Jonas", &tone(1.0), 32_000));
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].speaker, "Priya");
        assert_eq!(out[0].samples.len(), 2 * SR);
        out.extend(seg.flush());
        assert_eq!(out.len(), 2);
        assert_eq!(out[1].speaker, "Jonas");
        assert_eq!(out[1].start, 2 * SR as u64);
    }

    #[test]
    fn short_noise_is_dropped() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let pcm = cat(&[silence(1.0), tone(0.1), silence(2.0)]);
        assert!(run(&mut seg, Source::Me, "Me", &pcm, 0).is_empty());
    }

    #[test]
    fn chunk_size_does_not_change_the_result() {
        let pcm = cat(&[
            silence(0.5),
            tone(1.2),
            silence(1.0),
            tone(0.8),
            silence(0.3),
        ]);
        let mut whole = Segmenter::new(SegmenterConfig::default());
        let a = run(&mut whole, Source::Me, "Me", &pcm, 0);
        let mut chunked = Segmenter::new(SegmenterConfig::default());
        let mut b = Vec::new();
        let mut at = 0u64;
        for c in pcm.chunks(3_197) {
            b.extend(chunked.push(Source::Me, "Me", c, at));
            at += c.len() as u64;
        }
        b.extend(chunked.flush());
        assert_eq!(a, b);
        assert_eq!(a.len(), 2);
    }

    #[test]
    fn sources_keep_separate_buffers_and_times() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let mut out = Vec::new();
        // "me" starts at 0 s, "remote" joins at 3 s. Chunks of 200 ms alternate.
        let me = cat(&[tone(2.0), silence(4.0)]);
        let remote = cat(&[tone(1.0), silence(1.0)]);
        for (i, c) in me.chunks(3_200).enumerate() {
            let at = (i * 3_200) as u64;
            out.extend(seg.push(Source::Me, "Alex", c, at));
            if at >= 48_000 {
                let j = (at as usize - 48_000) / 3_200;
                if let Some(rc) = remote.chunks(3_200).nth(j) {
                    out.extend(seg.push(Source::Remote, "Priya", rc, at));
                }
            }
        }
        out.extend(seg.flush());
        let me_segs: Vec<_> = out.iter().filter(|s| s.source == Source::Me).collect();
        let remote_segs: Vec<_> = out.iter().filter(|s| s.source == Source::Remote).collect();
        assert_eq!(me_segs.len(), 1);
        assert_eq!(remote_segs.len(), 1);
        assert_eq!(me_segs[0].start, 0);
        assert!((remote_segs[0].start_secs() - 3.0).abs() < 0.01);
        assert!((remote_segs[0].end_secs() - 4.3).abs() < 0.04);
    }

    #[test]
    fn a_gap_in_time_starts_a_new_segment() {
        let mut seg = Segmenter::new(SegmenterConfig::default());
        let mut out = seg.push(Source::Me, "Me", &tone(1.0), 0);
        out.extend(seg.push(Source::Me, "Me", &tone(1.0), 10 * SR as u64));
        out.extend(seg.flush());
        assert_eq!(out.len(), 2);
        assert_eq!(out[1].start, 10 * SR as u64);
    }
}
