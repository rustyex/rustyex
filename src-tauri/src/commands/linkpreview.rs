//! Command of the link previews. The UI calls it only after the user turned the previews on.

use super::{CmdResult};
use crate::linkpreview::{self, LinkPreview};

/// Fetches the title, description and image of a link. Private and local addresses fail.
#[tauri::command]
pub async fn fetch_link_preview(url: String) -> CmdResult<Option<LinkPreview>> {
    linkpreview::fetch(&url, &linkpreview::Options::default()).await
}
