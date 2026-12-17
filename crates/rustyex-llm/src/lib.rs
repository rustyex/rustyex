//! A local language model for summaries. Text never leaves this computer.
//!
//! - [`model`] finds and downloads the model file.
//! - [`summarize`] builds the prompts and runs a summary on an [`Engine`].
//! - [`llama`] is the llama.cpp engine with Metal. It needs the "llama" feature.
//! - [`MockEngine`] answers with a fixed text for tests.
//!
//! Privacy rule: never log prompts or generated text. Log only counts and timings.

pub mod ask;
pub mod assist;
pub mod meeting;
pub mod model;
pub mod summarize;

#[cfg(feature = "llama")]
pub mod llama;

#[cfg(feature = "llama")]
pub use llama::LlamaEngine;
pub use model::{ModelManager, ModelSpec, ModelStatus, Progress};
pub use ask::Source as AskSource;
pub use assist::{Preset, rewrite, translate};
pub use meeting::{ChatLine, LocalNow, MeetingHint, extract_meeting};
pub use summarize::{
    Event, Line, Scope, UnreadMessage, UnreadSpace, normalize_action_items, render_summary_file,
    summarize_messages, summarize_transcript, summarize_unread,
};

use std::sync::{Arc, Mutex};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("download failed: {0}")]
    Http(String),
    #[error("the downloaded file {0} is damaged")]
    Checksum(String),
    #[error("cancelled")]
    Cancelled,
    #[error("the language model is not downloaded")]
    ModelMissing,
    #[error("there is nothing to summarize")]
    Empty,
    #[error("the text is too long for the language model")]
    TooLong,
    #[error("language model: {0}")]
    Engine(String),
}

pub type Result<T> = std::result::Result<T, Error>;

/// Something that continues a chat prompt.
pub trait Engine {
    /// Writes an answer to `user` and passes it to `on_text` in pieces.
    /// The answer stops when `on_text` returns false, at the end of the answer or after `max_tokens`.
    fn generate(
        &mut self,
        system: &str,
        user: &str,
        max_tokens: usize,
        on_text: &mut dyn FnMut(&str) -> bool,
    ) -> Result<()>;
}

/// An engine for tests. It returns the same answer for each prompt.
pub struct MockEngine {
    reply: String,
    prompts: Arc<Mutex<Vec<(String, String)>>>,
}

impl MockEngine {
    pub fn new(reply: impl Into<String>) -> Self {
        Self {
            reply: reply.into(),
            prompts: Arc::default(),
        }
    }

    /// The (system, user) pairs that the engine received. The handle stays valid after the engine moves.
    pub fn prompts(&self) -> Arc<Mutex<Vec<(String, String)>>> {
        self.prompts.clone()
    }
}

impl Engine for MockEngine {
    fn generate(
        &mut self,
        system: &str,
        user: &str,
        _max_tokens: usize,
        on_text: &mut dyn FnMut(&str) -> bool,
    ) -> Result<()> {
        self.prompts
            .lock()
            .unwrap()
            .push((system.to_string(), user.to_string()));
        for piece in self.reply.split_inclusive(' ') {
            if !on_text(piece) {
                break;
            }
        }
        Ok(())
    }
}
