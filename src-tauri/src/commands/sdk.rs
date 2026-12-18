//! The optional Webex JS SDK file. The user puts it into <app data>/sdk/.
//! rustyex checks the file and reports its version, size and SHA-256. The frontend loads it
//! through the asset protocol. The scope of that protocol is only this file.

use super::{err, CmdResult};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

/// Name of the SDK file inside the sdk folder.
pub const SDK_FILE_NAME: &str = "webex-sdk.js";

/// The SDK version that rustyex was tested with.
pub const TESTED_VERSION: &str = "3.13.1";
/// The first line of the browser bundle of the webex package.
const BANNER: &str = "/*! Webex JS SDK v";
/// The browser bundle is about 4.6 MB. Smaller files are not the SDK.
const MIN_SIZE: u64 = 500_000;
/// Larger files are not read as an SDK.
const MAX_SIZE: u64 = 64 * 1024 * 1024;
/// Bytes of the file start that the check reads.
const HEAD_LEN: usize = 1024;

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
    /// Version from the banner of the file, for example "3.13.1".
    pub version: Option<String>,
    /// True when the file passed the check and the app may load it.
    pub valid: bool,
    /// Why the file failed the check. None when the file is valid or missing.
    pub problem: Option<String>,
    /// True when the version is the one that rustyex was tested with.
    pub tested: bool,
}

/// Folder <app data>/sdk/.
pub fn sdk_dir(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app.path().app_data_dir().map_err(err)?.join("sdk"))
}

/// What the check found in the folder.
enum Found {
    /// The file with its size, its SHA-256 and its first bytes.
    Read(u64, String, Vec<u8>),
    /// A file above MAX_SIZE. It is not read.
    TooLarge(u64),
}

/// Opens the file once and reads at most MAX_SIZE + 1 bytes. A missing file is None.
fn read_file(path: &Path) -> std::io::Result<Option<Found>> {
    // Windows cannot open a folder as a file. A folder with the file name counts as no file.
    if path.is_dir() {
        return Ok(None);
    }
    let file = match std::fs::File::open(path) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
    };
    let meta = file.metadata()?;
    if !meta.is_file() {
        return Ok(None);
    }
    if meta.len() > MAX_SIZE {
        return Ok(Some(Found::TooLarge(meta.len())));
    }
    // The limit holds when the file grows during the read. The size check then refuses it.
    let mut file = file.take(MAX_SIZE + 1);
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    let mut size = 0u64;
    let mut head = Vec::with_capacity(HEAD_LEN);
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        if head.len() < HEAD_LEN {
            let take = (HEAD_LEN - head.len()).min(n);
            head.extend_from_slice(&buf[..take]);
        }
        hasher.update(&buf[..n]);
        size += n as u64;
    }
    if size > MAX_SIZE {
        return Ok(Some(Found::TooLarge(size)));
    }
    let hex = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    Ok(Some(Found::Read(size, hex, head)))
}

/// Reads the version from the banner at the start of the file.
fn parse_version(head: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(head);
    let rest = text.strip_prefix(BANNER)?;
    let version: String = rest
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    (!version.is_empty() && version.len() <= 32).then_some(version)
}

/// Checks the size and the start of the file. Returns the version, or the reason for a refusal.
fn inspect(size: u64, head: &[u8]) -> Result<String, String> {
    if size < MIN_SIZE {
        return Err("The file is too small for the Webex SDK.".into());
    }
    if size > MAX_SIZE {
        return Err("The file is too large for the Webex SDK.".into());
    }
    let Some(version) = parse_version(head) else {
        return Err("The file does not start with the Webex JS SDK banner. Use umd/webex.min.js from the webex package.".into());
    };
    if !String::from_utf8_lossy(head).contains("exports.Webex") {
        return Err("The file is not the browser bundle of the webex package. Use umd/webex.min.js.".into());
    }
    Ok(version)
}

/// Reports the SDK file in `dir`. A missing folder or file is not an error.
/// A file above MAX_SIZE is not read, so a wrong large file does not block the check. It has no SHA-256.
pub fn status_in(dir: &Path) -> CmdResult<SdkFileStatus> {
    let path = dir.join(SDK_FILE_NAME);
    let found = read_file(&path).map_err(err)?;
    let (size, sha256, verdict) = match found {
        None => (None, None, None),
        Some(Found::TooLarge(len)) => (Some(len), None, Some(inspect(len, &[]))),
        Some(Found::Read(len, hex, head)) => (Some(len), Some(hex), Some(inspect(len, &head))),
    };
    let exists = verdict.is_some();
    let (version, problem) = match verdict {
        Some(Ok(v)) => (Some(v), None),
        Some(Err(p)) => (None, Some(p)),
        None => (None, None),
    };
    Ok(SdkFileStatus {
        dir: dir.display().to_string(),
        path: path.display().to_string(),
        exists,
        size,
        sha256,
        valid: version.is_some(),
        tested: version.as_deref() == Some(TESTED_VERSION),
        version,
        problem,
    })
}

/// Deletes the SDK file in `dir`. A missing file is not an error. Other files stay.
pub fn remove_in(dir: &Path) -> CmdResult<SdkFileStatus> {
    let path = dir.join(SDK_FILE_NAME);
    if path.is_file() {
        std::fs::remove_file(&path).map_err(err)?;
    }
    status_in(dir)
}

/// Creates the sdk folder when it is missing. Returns the folder.
pub fn ensure_dir(dir: &Path) -> CmdResult<PathBuf> {
    std::fs::create_dir_all(dir).map_err(err)?;
    Ok(dir.to_path_buf())
}

/// Reports the SDK file in the app data folder. The report has its version, size and SHA-256.
#[tauri::command]
pub async fn sdk_file_status(app: AppHandle) -> CmdResult<SdkFileStatus> {
    let dir = sdk_dir(&app)?;
    tokio::task::spawn_blocking(move || status_in(&dir))
        .await
        .map_err(err)?
}

/// Deletes the SDK file from the app data folder.
#[tauri::command]
pub async fn sdk_remove(app: AppHandle) -> CmdResult<SdkFileStatus> {
    let dir = sdk_dir(&app)?;
    tokio::task::spawn_blocking(move || remove_in(&dir))
        .await
        .map_err(err)?
}

/// Opens the sdk folder in Finder or the file manager, so the user can put the file there.
/// The folder is created first. rustyex never downloads the SDK.
#[tauri::command]
pub async fn sdk_open_folder(app: AppHandle) -> CmdResult<()> {
    let dir = sdk_dir(&app)?;
    let dir = tokio::task::spawn_blocking(move || ensure_dir(&dir))
        .await
        .map_err(err)??;
    app.opener()
        .open_path(dir.to_string_lossy(), None::<&str>)
        .map_err(err)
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

    /// A fake bundle with the banner and the UMD wrapper. It has no Cisco code.
    fn fake_bundle(version: &str, filler: usize) -> String {
        format!(
            "/*! Webex JS SDK v{version} */\n!function(e,t){{e.Webex=t()}}(self,()=>({{}}));\n{}",
            "x".repeat(filler)
        )
    }

    #[test]
    fn existing_file_reports_sha256() {
        let dir = temp_dir("found");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(SDK_FILE_NAME), "abc").unwrap();
        let s = status_in(&dir).unwrap();
        assert!(s.exists);
        assert!(!s.valid);
        assert_eq!(s.size, Some(3));
        assert_eq!(
            s.sha256.as_deref(),
            Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        );
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn valid_bundle_reports_version() {
        let dir = temp_dir("valid");
        std::fs::create_dir_all(&dir).unwrap();
        let body = fake_bundle("3.13.1", 600_000).replace("e.Webex=t()", "exports.Webex=t()");
        std::fs::write(dir.join(SDK_FILE_NAME), body).unwrap();
        let s = status_in(&dir).unwrap();
        assert!(s.valid, "{:?}", s.problem);
        assert!(s.tested);
        assert_eq!(s.version.as_deref(), Some("3.13.1"));
        assert_eq!(s.problem, None);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn other_version_is_valid_but_not_tested() {
        let body = fake_bundle("4.0.0-beta.1", 600_000).replace("e.Webex=t()", "exports.Webex=t()");
        let head = &body.as_bytes()[..HEAD_LEN];
        assert_eq!(inspect(body.len() as u64, head).as_deref(), Ok("4.0.0-beta.1"));
    }

    #[test]
    fn refuses_small_file_and_wrong_start() {
        assert!(inspect(10, b"/*! Webex JS SDK v3.13.1 */ exports.Webex").unwrap_err().contains("too small"));
        let err = inspect(600_000, b"console.log('hello')").unwrap_err();
        assert!(err.contains("banner"));
        let err = inspect(600_000, b"/*! Webex JS SDK v3.13.1 */ module.exports = {}").unwrap_err();
        assert!(err.contains("browser bundle"));
        assert!(inspect(MAX_SIZE + 1, b"/*! Webex JS SDK v3.13.1 */ exports.Webex").unwrap_err().contains("too large"));
    }

    #[test]
    fn large_file_is_refused_without_reading_it() {
        let dir = temp_dir("large");
        std::fs::create_dir_all(&dir).unwrap();
        // A sparse file. It takes no space on the disk.
        let f = std::fs::File::create(dir.join(SDK_FILE_NAME)).unwrap();
        f.set_len(MAX_SIZE + 1).unwrap();
        drop(f);
        let s = status_in(&dir).unwrap();
        assert!(s.exists);
        assert!(!s.valid);
        assert_eq!(s.size, Some(MAX_SIZE + 1));
        assert_eq!(s.sha256, None);
        assert!(s.problem.as_deref().unwrap_or_default().contains("too large"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn folder_with_the_file_name_counts_as_no_file() {
        let dir = temp_dir("folder");
        std::fs::create_dir_all(dir.join(SDK_FILE_NAME)).unwrap();
        let s = status_in(&dir).unwrap();
        assert!(!s.exists);
        assert_eq!(s.problem, None);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn ensure_dir_creates_the_folder_once() {
        let root = temp_dir("ensure");
        let dir = root.join("sdk");
        assert!(!dir.exists());
        assert_eq!(ensure_dir(&dir).unwrap(), dir);
        assert!(dir.is_dir());
        // A second call keeps the folder and its files.
        std::fs::write(dir.join(SDK_FILE_NAME), "abc").unwrap();
        ensure_dir(&dir).unwrap();
        assert!(dir.join(SDK_FILE_NAME).is_file());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn remove_deletes_only_the_sdk_file() {
        let dir = temp_dir("remove");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(SDK_FILE_NAME), "abc").unwrap();
        std::fs::write(dir.join("other.txt"), "keep").unwrap();
        let s = remove_in(&dir).unwrap();
        assert!(!s.exists);
        assert!(dir.join("other.txt").is_file());
        // A second call finds no file and does not fail.
        assert!(!remove_in(&dir).unwrap().exists);
        let _ = std::fs::remove_dir_all(dir);
    }
}
