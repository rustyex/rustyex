//! File commands: list, info, preview, download and open.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use base64::Engine as _;
use rustex_core::{Engine, FileHit, FileInfo};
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
pub async fn file_preview(state: State<'_, AppState>, url: String) -> CmdResult<String> {
    let engine = engine(&state).await?;
    let info = cached_file_info(&state, &engine, &url).await?;
    let mime = info.mime_type.clone().unwrap_or_default();
    if !mime.starts_with("image/") {
        return Err("only images have a preview".into());
    }
    if info.size.is_some_and(|s| s > PREVIEW_MAX_BYTES) {
        return Err("the image is larger than 8 MB".into());
    }
    let (_, bytes) = engine.client.download_file(&url).await.map_err(err)?;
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
fn save_unique(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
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
pub async fn download_file(state: State<'_, AppState>, url: String) -> CmdResult<String> {
    let engine = engine(&state).await?;
    let dir = dirs::download_dir().ok_or("no Downloads folder on this system")?;
    let (name, bytes) = engine.client.download_file(&url).await.map_err(err)?;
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

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rustex-cmd-{}-{name}", std::process::id()));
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
}
