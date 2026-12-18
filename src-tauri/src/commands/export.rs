//! Export commands. The UI builds the file text. These commands read the cache and save a file.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use rustyex_core::MessageView;
use tauri::State;

/// Every cached message of a space, replies included, oldest first.
#[tauri::command]
pub async fn export_messages(
    state: State<'_, AppState>,
    room_id: String,
) -> CmdResult<Vec<MessageView>> {
    let engine = engine(&state).await?;
    engine.store.all_messages(&room_id).map_err(err)
}

/// Escapes text for an AppleScript string literal.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn applescript_quote(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Keeps a suggested file name safe. Slashes and colons would break the save dialog.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn safe_file_name(s: &str) -> String {
    let cleaned: String = s
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | ':' | '\n' | '\r') || c.is_control() { '-' } else { c })
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    if cleaned.is_empty() { "export".into() } else { cleaned }
}

/// Asks for a place with the macOS save dialog and writes the text there.
/// Returns the saved path, or null when the user cancels.
#[tauri::command]
pub async fn save_text_file(suggested_name: String, content: String) -> CmdResult<Option<String>> {
    tokio::task::spawn_blocking(move || save_with_dialog(&suggested_name, &content))
        .await
        .map_err(err)?
}

#[cfg(target_os = "macos")]
fn save_with_dialog(name: &str, content: &str) -> CmdResult<Option<String>> {
    let script = format!(
        "POSIX path of (choose file name with prompt \"Export\" default name \"{}\")",
        applescript_quote(&safe_file_name(name))
    );
    let out = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(err)?;
    if !out.status.success() {
        let text = String::from_utf8_lossy(&out.stderr);
        // Error -128 means the user pressed Cancel.
        if text.contains("-128") {
            return Ok(None);
        }
        return Err(format!("The save dialog failed. {}", text.trim()));
    }
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if path.is_empty() {
        return Ok(None);
    }
    std::fs::write(&path, content).map_err(err)?;
    Ok(Some(path))
}

#[cfg(not(target_os = "macos"))]
fn save_with_dialog(_name: &str, _content: &str) -> CmdResult<Option<String>> {
    Err("Export needs the macOS save dialog.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_applescript_text() {
        assert_eq!(applescript_quote(r#"a"b\c"#), r#"a\"b\\c"#);
    }

    #[test]
    fn file_names_are_safe() {
        assert_eq!(safe_file_name("a/b:c.md"), "a-b-c.md");
        assert_eq!(safe_file_name("  ..hidden "), "hidden");
        assert_eq!(safe_file_name("///"), "---");
        assert_eq!(safe_file_name(""), "export");
    }
}
