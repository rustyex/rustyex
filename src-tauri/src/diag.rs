//! Writes diagnostics from the UI to ui.log in the log folder. Used to debug calls.
//! The folder is ~/Library/Logs/rustyex on macOS and rustyex/logs in the local data folder elsewhere.

use std::io::Write;

#[tauri::command]
pub fn ui_log(msg: String) {
    let line = format!(
        "{} {}\n",
        chrono::Utc::now().to_rfc3339(),
        msg.chars().take(4000).collect::<String>()
    );
    eprint!("[ui] {line}");
    if let Some(dir) = log_dir() {
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("ui.log"))
        {
            let _ = f.write_all(line.as_bytes());
        }
    }
}

/// The folder of ui.log.
fn log_dir() -> Option<std::path::PathBuf> {
    #[cfg(target_os = "macos")]
    let dir = dirs::home_dir().map(|h| h.join("Library/Logs/rustyex"));
    #[cfg(not(target_os = "macos"))]
    let dir = dirs::data_local_dir().map(|d| d.join("rustyex").join("logs"));
    dir
}

/// Clock settings of macOS. The webview follows only the language, so it misses the region and the 24 hour switch.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemClock {
    /// True when the 24 hour switch in System Settings is on.
    force24: bool,
    /// True when macOS forces 12 hour time.
    force12: bool,
    /// The macOS locale, for example "en_US@rg=dezzzz" or "de_DE".
    locale: Option<String>,
}

#[cfg(target_os = "macos")]
fn read_global_default(key: &str) -> Option<String> {
    let out = std::process::Command::new("/usr/bin/defaults")
        .args(["read", "-g", key])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Linux and Windows have no global defaults. The webview locale applies there.
#[cfg(not(target_os = "macos"))]
fn read_global_default(_key: &str) -> Option<String> {
    None
}

#[tauri::command]
pub fn system_clock() -> SystemClock {
    let on = |k: &str| {
        read_global_default(k).is_some_and(|v| v == "1" || v.eq_ignore_ascii_case("true"))
    };
    SystemClock {
        force24: on("AppleICUForce24HourTime"),
        force12: on("AppleICUForce12HourTime"),
        locale: read_global_default("AppleLocale"),
    }
}

/// True when the app was started with RUSTYEX_SELFTEST=1. The UI then tests camera and microphone once.
#[tauri::command]
pub fn selftest_requested() -> bool {
    rustyex_core::migrate::env_var("RUSTYEX_SELFTEST").is_some_and(|v| v == "1")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn log_folder_follows_the_platform() {
        let Some(dir) = log_dir() else { return };
        #[cfg(target_os = "macos")]
        assert!(dir.ends_with("Library/Logs/rustyex"));
        #[cfg(not(target_os = "macos"))]
        assert!(dir.ends_with("rustyex/logs"));
    }
}
