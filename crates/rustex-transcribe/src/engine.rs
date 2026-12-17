//! The engine trait and its implementations.

use crate::{Error, Result};
use std::path::Path;
use transcribe_rs::onnx::Quantization;
use transcribe_rs::onnx::parakeet::{ParakeetModel, ParakeetParams, TimestampGranularity};

/// A speech to text engine. One call transcribes one segment.
///
/// Add other engines here, for example one per platform.
pub trait Engine: Send {
    /// A short id for logs, like "parakeet-v3".
    fn id(&self) -> &'static str;

    /// Transcribes one segment of 16 kHz mono samples in -1..1 and returns the text.
    fn transcribe(&mut self, samples: &[f32]) -> Result<String>;
}

/// NVIDIA Parakeet TDT 0.6B v3, int8, through transcribe-rs and ONNX Runtime on the CPU.
pub struct ParakeetEngine {
    model: ParakeetModel,
}

impl ParakeetEngine {
    /// Loads the model from a folder with the four ONNX and vocabulary files.
    pub fn load(dir: &Path) -> Result<Self> {
        let model = ParakeetModel::load(dir, &Quantization::Int8)
            .map_err(|e| Error::Engine(e.to_string()))?;
        Ok(Self { model })
    }
}

impl Engine for ParakeetEngine {
    fn id(&self) -> &'static str {
        "parakeet-v3"
    }

    fn transcribe(&mut self, samples: &[f32]) -> Result<String> {
        let params = ParakeetParams {
            timestamp_granularity: Some(TimestampGranularity::Segment),
            ..Default::default()
        };
        // transcribe_with adds the leading silence that Parakeet needs.
        let result = self
            .model
            .transcribe_with(samples, &params)
            .map_err(|e| Error::Engine(e.to_string()))?;
        Ok(result.text.trim().to_string())
    }
}
