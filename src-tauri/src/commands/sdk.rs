//! The optional Webex JS SDK file. The user puts it into <app data>/sdk/.
//! rustyex only reports whether the file exists and its SHA-256. Loading the file is planned.

use super::{err, CmdResult};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// Name of the SDK file inside the sdk folder.
pub const SDK_FILE_NAME: &str = "webex-sdk.js";

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SdkFileStatus {
    /// Folder where the user puts the SDK file.
    pub dir: String,
    /// Full path of the expected SDK file.
    pub path: String,
    pub exists: bool,
    pub size: Option<u64>,
    /// Lowercase hex SHA-256 of the file. None when the file is missing.
    pub sha256: Option<String>,
}

/// Folder <app data>/sdk/.
pub fn sdk_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("sdk"))
}

fn hash_file(path: &Path) -> std::io::Result<(u64, String)> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    let mut size = 0u64;
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        size += n as u64;
    }
    let hex = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    Ok((size, hex))
}

/// Reports the SDK file in `dir`. A missing folder or file is not an error.
pub fn status_in(dir: &Path) -> CmdResult<SdkFileStatus> {
    let path = dir.join(SDK_FILE_NAME);
    let found = if path.is_file() { Some(hash_file(&path).map_err(err)?) } else { None };
    Ok(SdkFileStatus {
        dir: dir.display().to_string(),
        path: path.display().to_string(),
        exists: found.is_some(),
        size: found.as_ref().map(|f| f.0),
        sha256: found.map(|f| f.1),
    })
}

/// Tells whether the SDK file exists in the app data folder and gives its SHA-256.
#[tauri::command]
pub async fn sdk_file_status(app: AppHandle) -> CmdResult<SdkFileStatus> {
    let dir = sdk_dir(&app)?;
    tokio::task::spawn_blocking(move || status_in(&dir))
        .await
        .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("rustyex-sdk-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn missing_folder_reports_no_file() {
        let dir = temp_dir("missing");
        let s = status_in(&dir).unwrap();
        assert!(!s.exists);
        assert_eq!(s.sha256, None);
        assert_eq!(s.size, None);
    }

    #[test]
    fn existing_file_reports_sha256() {
        let dir = temp_dir("found");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(SDK_FILE_NAME), "abc").unwrap();
        let s = status_in(&dir).unwrap();
        assert!(s.exists);
        assert_eq!(s.size, Some(3));
        assert_eq!(
            s.sha256.as_deref(),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        );
        let _ = std::fs::remove_dir_all(dir);
    }
}
