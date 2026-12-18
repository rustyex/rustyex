//! Core of rustyex: local cache, sync, search, settings and credentials.
//!
//! INTERFACE FILE: the public types here are the contract with the Tauri app.

pub mod attention;
pub mod auth;
pub mod error;
pub mod migrate;
pub mod settings;
pub mod store;
pub mod sync;
pub mod view;

pub use error::{Error, Result};
pub use store::{OutboxFile, OutboxFileView, OutboxItem, OutboxView, Store};
pub use sync::{CoreEvent, Engine};
pub use view::*;
