//! Spotlight commands. The UI keeps the index of spaces and people up to date with them.

use super::CmdResult;
use crate::spotlight::{self, Entry, ItemRef};

/// Adds or replaces items. Returns how many items the index got.
#[tauri::command]
pub fn spotlight_index(entries: Vec<Entry>) -> CmdResult<usize> {
    spotlight::index(entries)
}

/// Removes items.
#[tauri::command]
pub fn spotlight_remove(items: Vec<ItemRef>) -> CmdResult<()> {
    spotlight::remove(&items)
}

/// Removes every item of the app.
#[tauri::command]
pub fn spotlight_clear() -> CmdResult<()> {
    spotlight::clear();
    Ok(())
}
