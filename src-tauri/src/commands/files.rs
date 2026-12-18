//! File commands: list, info, preview, download, open and the preview cache.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use base64::Engine as _;
use rustyex_core::{Engine, FileHit, FileInfo};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

/// Largest image that file_preview returns.
const PREVIEW_MAX_BYTES: u64 = 8 * 1024 * 1024;

#[tauri::command]
pub async fn room_files(state: State<'_, AppState>, room_id: String) -> CmdResult<Vec<FileHit>> {
    engine(&state)
        .await?
        .store
        .search_files("", Some(&room_id), 1000)
        .map_err(err)
}

/// HEAD info of a file URL, cached in memory.
async fn cached_file_info(
    state: &State<'_, AppState>,
    engine: &Engine,
    url: &str,
) -> CmdResult<FileInfo> {
    if let Some(info) = state
        .file_infos
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(url)
    {
        return Ok(info.clone());
    }
    let meta = engine.client.file_info(url).await.map_err(err)?;
    let info = FileInfo {
        url: url.to_string(),
        name: meta.name,
        size: meta.size,
        mime_type: meta.mime_type,
    };
    state
        .file_infos
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(url.to_string(), info.clone());
    Ok(info)
}

#[tauri::command]
pub async fn file_info(state: State<'_, AppState>, url: String) -> CmdResult<FileInfo> {
    let engine = engine(&state).await?;
    cached_file_info(&state, &engine, &url).await
}

#[tauri::command]
pub async fn file_preview(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> CmdResult<String> {
    let engine = engine(&state).await?;
    let info = cached_file_info(&state, &engine, &url).await?;
    let mime = info.mime_type.clone().unwrap_or_default();
    if !mime.starts_with("image/") {
        return Err("only images have a preview".into());
    }
    if info.size.is_some_and(|s| s > PREVIEW_MAX_BYTES) {
        return Err("the image is larger than 8 MB".into());
    }
    // The viewer reads the same cached file later, so the image downloads once.
    let path = ensure_cached(&app, &engine, &url).await?;
    let bytes = tokio::task::spawn_blocking(move || std::fs::read(path))
        .await
        .map_err(err)?
        .map_err(err)?;
    if bytes.len() as u64 > PREVIEW_MAX_BYTES {
        return Err("the image is larger than 8 MB".into());
    }
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

/// Keeps only the last path component and removes characters that are unsafe in a file name.
fn sanitize_file_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let cleaned: String = last
        .chars()
        .filter(|c| !c.is_control() && *c != ':')
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    if cleaned.is_empty() {
        "file".to_string()
    } else {
        cleaned
    }
}

/// Writes the bytes to a new file in `dir`. A taken name gets " (1)", " (2)" before the extension.
pub(crate) fn save_unique(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    use std::io::Write;
    std::fs::create_dir_all(dir)?;
    let name = sanitize_file_name(name);
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name.as_str(), ""),
    };
    for n in 0..10_000 {
        let candidate = if n == 0 {
            name.clone()
        } else {
            format!("{stem} ({n}){ext}")
        };
        let path = dir.join(candidate);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut f) => {
                f.write_all(bytes)?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::other("too many files with the same name"))
}

#[tauri::command]
pub async fn download_file(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> CmdResult<String> {
    let engine = engine(&state).await?;
    let dir = dirs::download_dir().ok_or("no Downloads folder on this system")?;
    let cached = preview_cache_root(&app)
        .ok()
        .and_then(|root| cached_in(&root.join(cache_key(&url))));
    let (name, bytes) = match cached.and_then(|p| {
        Some((
            p.file_name()?.to_string_lossy().into_owned(),
            std::fs::read(&p).ok()?,
        ))
    }) {
        Some(hit) => hit,
        None => engine.client.download_file(&url).await.map_err(err)?,
    };
    let path = tokio::task::spawn_blocking(move || save_unique(&dir, &name, &bytes))
        .await
        .map_err(err)?
        .map_err(err)?;
    Ok(path.to_string_lossy().into_owned())
}

#[derive(Debug, PartialEq)]
enum External {
    Url(String),
    Path(PathBuf),
}

/// Allows https URLs and existing paths inside the Downloads folder.
fn check_external(target: &str, downloads: Option<&Path>) -> Result<External, String> {
    let target = target.trim();
    if target.to_ascii_lowercase().starts_with("https://") && target.len() > "https://".len() {
        return Ok(External::Url(target.to_string()));
    }
    if target.contains("://") || target.starts_with("mailto:") || target.starts_with("javascript:")
    {
        return Err("only https links can be opened".into());
    }
    let downloads = downloads.ok_or("no Downloads folder on this system")?;
    let downloads = downloads.canonicalize().map_err(err)?;
    let path = Path::new(target).canonicalize().map_err(err)?;
    if path.starts_with(&downloads) {
        Ok(External::Path(path))
    } else {
        Err("only files in the Downloads folder can be opened".into())
    }
}

#[tauri::command]
pub async fn open_external(app: AppHandle, target: String) -> CmdResult<()> {
    match check_external(&target, dirs::download_dir().as_deref())? {
        External::Url(url) => app.opener().open_url(url, None::<&str>).map_err(err),
        External::Path(path) => app
            .opener()
            .open_path(path.to_string_lossy(), None::<&str>)
            .map_err(err),
    }
}

// ---------- preview cache ----------

/// Largest file that file_read sends to the viewer.
const VIEW_MAX_BYTES: u64 = 200 * 1024 * 1024;
/// Cached previews older than this are deleted at app start.
pub const CACHE_MAX_AGE: std::time::Duration = std::time::Duration::from_secs(7 * 24 * 3600);

/// Folder of the preview cache. Each file URL gets one sub folder.
pub fn preview_cache_root(app: &AppHandle) -> CmdResult<PathBuf> {
    use tauri::Manager;
    Ok(app.path().app_cache_dir().map_err(err)?.join("previews"))
}

/// Folder name of a file URL. The token never goes into it.
fn cache_key(url: &str) -> String {
    use sha2::{Digest, Sha256};
    Sha256::digest(url.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// The cached file in `dir`, if a download finished there.
fn cached_in(dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| {
            p.is_file()
                && !p
                    .file_name()
                    .is_some_and(|n| n.to_string_lossy().starts_with(".part"))
        })
}

/// Writes the bytes under the sanitized name. A temp file and a rename keep half files out.
fn store_cached(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let part = dir.join(format!(".part-{}-{nanos}", std::process::id()));
    std::fs::write(&part, bytes)?;
    let path = dir.join(sanitize_file_name(name));
    std::fs::rename(&part, &path)?;
    Ok(path)
}

/// Returns the cached copy of a file URL. Downloads it once with the token when it is missing.
async fn ensure_cached(app: &AppHandle, engine: &Engine, url: &str) -> CmdResult<PathBuf> {
    let dir = preview_cache_root(app)?.join(cache_key(url));
    let probe = dir.clone();
    let hit = tokio::task::spawn_blocking(move || {
        let hit = cached_in(&probe);
        if let Some(p) = &hit {
            // A reused file stays in the cache for another 7 days.
            if let Ok(f) = std::fs::File::options().write(true).open(p) {
                let _ = f.set_modified(std::time::SystemTime::now());
            }
        }
        hit
    })
    .await
    .map_err(err)?;
    if let Some(p) = hit {
        return Ok(p);
    }
    let (name, bytes) = engine.client.download_file(url).await.map_err(err)?;
    tokio::task::spawn_blocking(move || store_cached(&dir, &name, &bytes))
        .await
        .map_err(err)?
        .map_err(err)
}

/// Deletes cache folders whose newest file is older than `max_age`. Returns the number of deleted folders.
pub fn prune_cache(root: &Path, max_age: std::time::Duration, now: std::time::SystemTime) -> usize {
    let Ok(entries) = std::fs::read_dir(root) else {
        return 0;
    };
    let mut removed = 0;
    for dir in entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()) {
        let newest = std::fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| e.metadata().ok()?.modified().ok())
            .max();
        let old = match newest {
            Some(t) => now.duration_since(t).is_ok_and(|age| age > max_age),
            None => true,
        };
        if old && std::fs::remove_dir_all(&dir).is_ok() {
            removed += 1;
        }
    }
    removed
}

/// Sends the bytes of a file to the viewer. Rejects files over `limit` bytes.
#[tauri::command]
pub async fn file_read(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    limit: Option<u64>,
) -> CmdResult<tauri::ipc::Response> {
    let engine = engine(&state).await?;
    let limit = limit.unwrap_or(VIEW_MAX_BYTES).min(VIEW_MAX_BYTES);
    if let Ok(info) = cached_file_info(&state, &engine, &url).await
        && info.size.is_some_and(|s| s > limit)
    {
        return Err("the file is too large to preview".into());
    }
    let path = ensure_cached(&app, &engine, &url).await?;
    let bytes = tokio::task::spawn_blocking(move || -> std::io::Result<Vec<u8>> {
        if std::fs::metadata(&path)?.len() > limit {
            return Err(std::io::Error::other("the file is too large to preview"));
        }
        std::fs::read(&path)
    })
    .await
    .map_err(err)?
    .map_err(err)?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Returns the path of the cached copy of a file. A drag out of the message list uses it.
/// The cache downloads the file once. Files over `max_bytes` are refused.
#[tauri::command]
pub async fn file_cache_path(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    max_bytes: Option<u64>,
) -> CmdResult<String> {
    let engine = engine(&state).await?;
    if let (Some(max), Ok(info)) = (max_bytes, cached_file_info(&state, &engine, &url).await)
        && info.size.is_some_and(|s| s > max)
    {
        return Err("the file is too large to drag".into());
    }
    let path = ensure_cached(&app, &engine, &url).await?;
    Ok(path.to_string_lossy().into_owned())
}

/// Opens the cached copy of a file in its default app.
#[tauri::command]
pub async fn file_open(app: AppHandle, state: State<'_, AppState>, url: String) -> CmdResult<()> {
    let engine = engine(&state).await?;
    let path = ensure_cached(&app, &engine, &url).await?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(err)
}

/// The Quick Look process that is open now.
static QUICK_LOOK: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);

/// Shows the cached copy of a file in the macOS Quick Look panel.
#[tauri::command]
pub async fn file_quick_look(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> CmdResult<()> {
    if !cfg!(target_os = "macos") {
        return Err("Quick Look is only on macOS".into());
    }
    let engine = engine(&state).await?;
    let path = ensure_cached(&app, &engine, &url).await?;
    let mut slot = QUICK_LOOK.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(mut old) = slot.take() {
        let _ = old.kill();
        let _ = old.wait();
    }
    let child = std::process::Command::new("/usr/bin/qlmanage")
        .arg("-p")
        .arg(&path)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(err)?;
    *slot = Some(child);
    Ok(())
}

/// Puts the cached copy of a file on the clipboard, so Finder and Mail can paste it.
#[tauri::command]
pub async fn file_copy(app: AppHandle, state: State<'_, AppState>, url: String) -> CmdResult<()> {
    if !cfg!(target_os = "macos") {
        return Err("copying files is only on macOS".into());
    }
    let engine = engine(&state).await?;
    let path = ensure_cached(&app, &engine, &url).await?;
    // The path goes in as an argument, so no text of it is parsed as AppleScript.
    let out = tokio::process::Command::new("/usr/bin/osascript")
        .args([
            "-e",
            "on run argv",
            "-e",
            "set the clipboard to (POSIX file (item 1 of argv))",
            "-e",
            "end run",
        ])
        .arg(&path)
        .output()
        .await
        .map_err(err)?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rustyex-cmd-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn download_names_do_not_overwrite() {
        let dir = temp_dir("save");
        let a = save_unique(&dir, "report.pdf", b"1").unwrap();
        let b = save_unique(&dir, "report.pdf", b"2").unwrap();
        let c = save_unique(&dir, "report.pdf", b"3").unwrap();
        let names: Vec<_> = [a, b, c]
            .iter()
            .map(|p| p.file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, ["report.pdf", "report (1).pdf", "report (2).pdf"]);
        assert_eq!(std::fs::read(dir.join("report.pdf")).unwrap(), b"1");
        let d = save_unique(&dir, "noext", b"x").unwrap();
        let e = save_unique(&dir, "noext", b"y").unwrap();
        assert_eq!(e.file_name().unwrap().to_string_lossy(), "noext (1)");
        assert_eq!(d.file_name().unwrap().to_string_lossy(), "noext");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn file_names_are_sanitized() {
        assert_eq!(sanitize_file_name("../../etc/passwd"), "passwd");
        assert_eq!(sanitize_file_name("..\\x.txt"), "x.txt");
        assert_eq!(sanitize_file_name(".hidden"), "hidden");
        assert_eq!(sanitize_file_name(""), "file");
    }

    #[test]
    fn open_external_allows_https_and_downloads_only() {
        let dir = temp_dir("open");
        let inside = dir.join("a.txt");
        std::fs::write(&inside, "x").unwrap();
        assert_eq!(
            check_external("https://example.com/a", Some(&dir)),
            Ok(External::Url("https://example.com/a".into()))
        );
        assert!(check_external("http://example.com", Some(&dir)).is_err());
        assert!(check_external("file:///etc/passwd", Some(&dir)).is_err());
        assert!(check_external("javascript:alert(1)", Some(&dir)).is_err());
        assert!(matches!(
            check_external(inside.to_str().unwrap(), Some(&dir)),
            Ok(External::Path(_))
        ));
        assert!(check_external("/etc/hosts", Some(&dir)).is_err());
        let sneaky = format!("{}/../a.txt", dir.display());
        assert!(check_external(&sneaky, Some(&dir.join("sub"))).is_err());
        assert!(check_external(inside.to_str().unwrap(), None).is_err());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn cache_keys_are_stable_hex() {
        let a = cache_key("https://webexapis.com/v1/contents/abc");
        assert_eq!(a.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(a, cache_key("https://webexapis.com/v1/contents/abc"));
        assert_ne!(a, cache_key("https://webexapis.com/v1/contents/abd"));
    }

    #[test]
    fn cached_files_are_found_and_named() {
        let root = temp_dir("cache");
        let dir = root.join(cache_key("u"));
        assert_eq!(cached_in(&dir), None);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(".part-1-2"), b"half").unwrap();
        assert_eq!(cached_in(&dir), None);
        let p = store_cached(&dir, "../Report.pdf", b"%PDF").unwrap();
        assert_eq!(p.file_name().unwrap().to_string_lossy(), "Report.pdf");
        assert_eq!(cached_in(&dir), Some(p));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn prune_deletes_only_old_folders() {
        use std::time::{Duration, SystemTime};
        let root = temp_dir("prune");
        let old = root.join("old");
        let fresh = root.join("fresh");
        let empty = root.join("empty");
        for d in [&old, &fresh, &empty] {
            std::fs::create_dir_all(d).unwrap();
        }
        std::fs::write(old.join("a.pdf"), b"x").unwrap();
        std::fs::write(fresh.join("b.pdf"), b"y").unwrap();
        let now = SystemTime::now();
        std::fs::File::options()
            .write(true)
            .open(old.join("a.pdf"))
            .unwrap()
            .set_modified(now - Duration::from_secs(8 * 24 * 3600))
            .unwrap();
        assert_eq!(prune_cache(&root, CACHE_MAX_AGE, now), 2);
        assert!(!old.exists());
        assert!(!empty.exists());
        assert!(fresh.join("b.pdf").exists());
        assert_eq!(prune_cache(&root.join("missing"), CACHE_MAX_AGE, now), 0);
        let _ = std::fs::remove_dir_all(root);
    }
}
