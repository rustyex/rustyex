use rustyex_core::{Engine, FileInfo, Store};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::sync::RwLock;

/// Holds the engine after login. `None` while logged out.
#[derive(Default)]
pub struct AppState {
    pub engine: RwLock<Option<Arc<Engine>>>,
    pub live: RwLock<Option<tokio::task::JoinHandle<()>>>,
    /// Background task that refreshes an OAuth token before it ends.
    pub refresher: RwLock<Option<tokio::task::JoinHandle<()>>>,
    pub store: RwLock<Option<Arc<Store>>>,
    /// Results of HEAD requests by file URL.
    pub file_infos: Mutex<HashMap<String, FileInfo>>,
}
