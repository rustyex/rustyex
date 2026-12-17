//! Disk cache of the space avatars. The Webex SDK decrypts an avatar in the webview.
//! The webview sends the small image here as a data URL. One JSON file per space holds the avatar url,
//! so the UI sees a changed avatar and replaces the file. The folder is <app data>/avatars/.

use super::{err, CmdResult};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// A data URL larger than this is not an avatar of 96 pixels.
const MAX_DATA_URL: usize = 400_000;
/// The cache keeps at most this many files. The list command ignores the rest.
const MAX_ENTRIES: usize = 2000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AvatarEntry {
    /// The id of the space.
    pub room_id: String,
    /// The url of the encrypted avatar in Webex. A new url means a new avatar.
    pub url: String,
    /// The small image as data URL.
    pub data_url: String,
}

/// Folder <app data>/avatars/.
fn avatar_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("avatars"))
}

/// The file name comes from a hash. A room id never becomes a part of a path.
fn file_for(dir: &Path, room_id: &str) -> PathBuf {
    let hex: String = Sha256::digest(room_id.as_bytes()).iter().map(|b| format!("{b:02x}")).collect();
    dir.join(format!("{hex}.json"))
}

/// Accepts only a small data URL of an image.
fn valid_data_url(s: &str) -> bool {
    s.len() <= MAX_DATA_URL
        && ["data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"]
            .iter()
            .any(|p| s.starts_with(p))
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b':' | b'/' | b';' | b',' | b'+' | b'='))
}

fn put_in(dir: &Path, entry: &AvatarEntry) -> CmdResult<()> {
    if entry.room_id.is_empty() || entry.url.is_empty() {
        return Err("room id and url are required".into());
    }
    if !valid_data_url(&entry.data_url) {
        return Err("the avatar is not a small image".into());
    }
    std::fs::create_dir_all(dir).map_err(err)?;
    let path = file_for(dir, &entry.room_id);
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec(entry).map_err(err)?).map_err(err)?;
    std::fs::rename(&tmp, &path).map_err(err)
}

fn list_in(dir: &Path) -> Vec<AvatarEntry> {
    let Ok(rd) = std::fs::read_dir(dir) else { return Vec::new() };
    rd.filter_map(|e| e.ok())
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .take(MAX_ENTRIES)
        .filter_map(|e| std::fs::read(e.path()).ok())
        .filter_map(|b| serde_json::from_slice::<AvatarEntry>(&b).ok())
        .filter(|e| valid_data_url(&e.data_url))
        .collect()
}

fn remove_in(dir: &Path, room_id: &str) {
    let _ = std::fs::remove_file(file_for(dir, room_id));
}

/// Returns all cached avatars. The UI shows them before the SDK has answered.
#[tauri::command]
pub async fn avatar_cache_list(app: AppHandle) -> CmdResult<Vec<AvatarEntry>> {
    let dir = avatar_dir(&app)?;
    tokio::task::spawn_blocking(move || list_in(&dir)).await.map_err(err)
}

/// Stores the avatar of one space. It replaces an older avatar of that space.
#[tauri::command]
pub async fn avatar_cache_put(app: AppHandle, entry: AvatarEntry) -> CmdResult<()> {
    let dir = avatar_dir(&app)?;
    tokio::task::spawn_blocking(move || put_in(&dir, &entry)).await.map_err(err)?
}

/// Deletes the cached avatar of one space.
#[tauri::command]
pub async fn avatar_cache_remove(app: AppHandle, room_id: String) -> CmdResult<()> {
    let dir = avatar_dir(&app)?;
    tokio::task::spawn_blocking(move || remove_in(&dir, &room_id)).await.map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rustyex-avatars-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn entry(room: &str, url: &str) -> AvatarEntry {
        AvatarEntry { room_id: room.into(), url: url.into(), data_url: "data:image/png;base64,iVBORw0KGgo=".into() }
    }

    #[test]
    fn file_name_is_a_hash() {
        let p = file_for(Path::new("/x"), "../../etc/passwd");
        let name = p.file_name().unwrap().to_string_lossy().into_owned();
        assert_eq!(name.len(), 64 + 5);
        assert!(name.ends_with(".json"));
        assert!(!name.contains('/') && !name.contains(".."));
    }

    #[test]
    fn put_list_replace_remove() {
        let dir = temp_dir("roundtrip");
        put_in(&dir, &entry("room-1", "https://f/1")).unwrap();
        put_in(&dir, &entry("room-2", "https://f/2")).unwrap();
        assert_eq!(list_in(&dir).len(), 2);
        put_in(&dir, &entry("room-1", "https://f/3")).unwrap();
        let list = list_in(&dir);
        assert_eq!(list.len(), 2);
        assert!(list.iter().any(|e| e.room_id == "room-1" && e.url == "https://f/3"));
        remove_in(&dir, "room-1");
        assert_eq!(list_in(&dir).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_bad_input() {
        let dir = temp_dir("bad");
        let mut e = entry("room-1", "https://f/1");
        e.data_url = "data:text/html;base64,PGI+".into();
        assert!(put_in(&dir, &e).is_err());
        e.data_url = format!("data:image/png;base64,{}", "A".repeat(MAX_DATA_URL));
        assert!(put_in(&dir, &e).is_err());
        assert!(put_in(&dir, &entry("", "u")).is_err());
        assert!(list_in(&dir).is_empty());
    }

    #[test]
    fn list_skips_damaged_files() {
        let dir = temp_dir("damaged");
        put_in(&dir, &entry("room-1", "https://f/1")).unwrap();
        std::fs::write(dir.join("junk.json"), b"{not json").unwrap();
        assert_eq!(list_in(&dir).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
