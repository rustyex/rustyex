//! Local meeting transcription. Audio and text stay on this machine.
//!
//! - [`engine`] has the [`Engine`] trait and the Parakeet engine.
//! - [`model`] finds and downloads model files.
//! - [`segmenter`] cuts PCM into segments at pauses, speaker changes and a length limit.
//! - [`session`] runs the segmenter and the engine on a worker thread.
//! - [`markdown`] writes a transcript as Markdown.
//!
//! Privacy rule: never log transcript text or audio. Log only counts and timings.

pub mod engine;
pub mod markdown;
pub mod model;
pub mod segmenter;
pub mod session;

pub use engine::{Engine, ParakeetEngine};
pub use model::{ModelManager, ModelSpec, ModelStatus, Progress};
pub use segmenter::{Segment, Segmenter, SegmenterConfig, Source};
pub use session::{Line, Session, SessionEvent};

/// Sample rate of all PCM in this crate.
pub const SAMPLE_RATE: u32 = 16_000;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("download failed: {0}")]
    Http(String),
    #[error("the downloaded file {0} is damaged")]
    Checksum(String),
    #[error("the download was cancelled")]
    Cancelled,
    #[error("the model is not downloaded")]
    ModelMissing,
    #[error("transcription engine: {0}")]
    Engine(String),
}

pub type Result<T> = std::result::Result<T, Error>;

/// Gives freed heap pages back to the system. The model needs about 1 GB while it runs.
/// The macOS allocator keeps freed pages until memory gets tight, so the process would look larger than it is.
pub fn release_memory() {
    #[cfg(target_os = "macos")]
    {
        unsafe extern "C" {
            fn malloc_zone_pressure_relief(zone: *mut std::ffi::c_void, goal: usize) -> usize;
        }
        // SAFETY: a null zone means all zones. A goal of 0 means release as much as possible.
        let freed = unsafe { malloc_zone_pressure_relief(std::ptr::null_mut(), 0) };
        tracing::info!(
            "transcribe: released {} MB of free heap",
            freed / (1024 * 1024)
        );
    }
}

/// Converts signed 16-bit PCM to f32 samples in -1..1.
pub fn pcm_to_f32(pcm: &[i16]) -> Vec<f32> {
    pcm.iter().map(|&s| s as f32 / 32768.0).collect()
}

/// Reads little-endian s16 bytes. A trailing odd byte is dropped.
pub fn pcm_from_le_bytes(bytes: &[u8]) -> Vec<i16> {
    bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|b| i16::from_le_bytes(*b))
        .collect()
}
