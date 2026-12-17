//! Typed client for the Webex REST API (https://developer.webex.com/docs/api)
//! and the Mercury websocket that delivers live events.
//!
//! INTERFACE FILE: the public types and signatures here are the contract with
//! `rustyex-core`. Change them only together with the callers.

pub mod client;
pub mod error;
pub mod events;
pub mod ids;
mod mercury;
pub mod model;

pub use client::WebexClient;
pub use error::{Error, Result};
pub use events::{EventStream, WebexEvent};
pub use ids::{ResourceKind, uuid_to_rest_id};
pub use mercury::Device;
pub use model::*;
