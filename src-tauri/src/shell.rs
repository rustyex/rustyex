//! The menu bar item and the global shortcut.
//!
//! The UI sends the numbers and texts of the menu with `update_tray`. A menu click or the
//! shortcut reaches the UI as the Tauri event "app-action".

use serde::Deserialize;
use serde_json::json;
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

const TRAY_ID: &str = "main";

/// What the menu bar item shows. The UI computes it from its own state.
#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct TrayInfo {
    /// Unread count of the spaces that are not muted.
    pub unread: u32,
    /// Title and local start time of the next meeting. None when there is none.
    pub next_title: Option<String>,
    pub next_time: Option<String>,
    /// Join link of the next meeting.
    pub next_link: Option<String>,
    /// The quiet hours setting is on.
    pub quiet_enabled: bool,
    /// Quiet hours are running now.
    pub quiet_active: bool,
    /// Focus mode is on. The unread count already follows it.
    pub focus_active: bool,
}

static LAST_INFO: Mutex<Option<TrayInfo>> = Mutex::new(None);
static HOTKEY: Mutex<Option<String>> = Mutex::new(None);

/// Text beside the icon. Empty when nothing needs attention.
pub(crate) fn title_text(info: &TrayInfo) -> String {
    let mut parts = Vec::new();
    if info.quiet_active {
        parts.push("\u{263E}".to_owned());
    }
    if info.unread > 0 {
        parts.push(info.unread.to_string());
    }
    parts.join(" ")
}

/// The line that names the next meeting.
pub(crate) fn meeting_label(info: &TrayInfo) -> String {
    match (&info.next_title, &info.next_time) {
        (Some(title), Some(time)) => format!("Next: {title}, {time}"),
        (Some(title), None) => format!("Next: {title}"),
        _ => "No upcoming meetings".to_owned(),
    }
}

/// True when the menu can offer Join.
pub(crate) fn can_join(info: &TrayInfo) -> bool {
    info.next_title.is_some() && info.next_link.as_deref().is_some_and(|l| !l.is_empty())
}

fn tooltip(info: &TrayInfo) -> String {
    let mut text = if info.unread > 0 {
        format!("rustyex, {} unread", info.unread)
    } else {
        "rustyex".to_owned()
    };
    if info.focus_active {
        text.push_str(", focus mode");
    }
    text
}

/// The registered global shortcut. None when it is off.
fn current_hotkey() -> Option<String> {
    HOTKEY.lock().ok().and_then(|g| g.clone()).filter(|h| !h.is_empty())
}

/// Builds the menu. A shortcut that the menu cannot parse falls back to a menu without keys.
fn build_menu(app: &AppHandle, info: &TrayInfo) -> tauri::Result<Menu<tauri::Wry>> {
    let hotkey = current_hotkey();
    build_menu_with(app, info, hotkey.as_deref()).or_else(|e| {
        if hotkey.is_some() {
            tracing::warn!("menu shortcut text rejected: {e}");
            build_menu_with(app, info, None)
        } else {
            Err(e)
        }
    })
}

fn build_menu_with(app: &AppHandle, info: &TrayInfo, hotkey: Option<&str>) -> tauri::Result<Menu<tauri::Wry>> {
    let open = MenuItem::with_id(app, "open", "Open rustyex", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", meeting_label(info), false, None::<&str>)?;
    let join = MenuItem::with_id(app, "join", "Join the meeting", can_join(info), None::<&str>)?;
    let new = MenuItem::with_id(app, "new", "New message", true, None::<&str>)?;
    let palette = MenuItem::with_id(app, "palette", "Command palette", true, hotkey)?;
    let quiet = CheckMenuItem::with_id(
        app,
        "quiet",
        "Quiet hours",
        true,
        info.quiet_enabled,
        None::<&str>,
    )?;
    let focus = CheckMenuItem::with_id(
        app,
        "focus",
        "Focus mode",
        true,
        info.focus_active,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit rustyex", true, None::<&str>)?;
    let sep = || PredefinedMenuItem::separator(app);
    Menu::with_items(
        app,
        &[&open, &sep()?, &next, &join, &sep()?, &new, &palette, &quiet, &focus, &sep()?, &quit],
    )
}

/// Creates the menu bar item. Call it once at startup.
pub(crate) fn init(app: &AppHandle) -> tauri::Result<()> {
    let info = TrayInfo::default();
    let menu = build_menu(app, &info)?;
    let mut builder = tauri::tray::TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(true)
        .tooltip(tooltip(&info))
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()));
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => crate::notify::show_window(app),
        "new" => {
            crate::notify::show_window(app);
            action(app, json!({ "action": "new-message" }));
        }
        "palette" => {
            crate::notify::show_window(app);
            action(app, json!({ "action": "palette" }));
        }
        "quiet" => action(app, json!({ "action": "toggle-quiet" })),
        "focus" => action(app, json!({ "action": "toggle-focus" })),
        "join" => {
            let info = LAST_INFO.lock().ok().and_then(|g| g.clone());
            if let Some(info) = info.filter(can_join) {
                crate::notify::show_window(app);
                action(
                    app,
                    json!({
                        "action": "join",
                        "title": info.next_title,
                        "webLink": info.next_link,
                    }),
                );
            }
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn action(app: &AppHandle, payload: serde_json::Value) {
    if let Err(e) = app.emit("app-action", payload) {
        tracing::warn!("could not send app action: {e}");
    }
}

/// Replaces the menu, the title and the tooltip.
pub(crate) fn update(app: &AppHandle, info: TrayInfo) -> Result<(), String> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    let menu = build_menu(app, &info).map_err(|e| e.to_string())?;
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    let title = title_text(&info);
    tray.set_title((!title.is_empty()).then_some(title))
        .map_err(|e| e.to_string())?;
    tray.set_tooltip(Some(tooltip(&info)))
        .map_err(|e| e.to_string())?;
    if let Ok(mut last) = LAST_INFO.lock() {
        *last = Some(info);
    }
    Ok(())
}

fn register(app: &AppHandle, accelerator: &str) -> Result<(), String> {
    app.global_shortcut()
        .on_shortcut(accelerator, |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                crate::notify::show_window(app);
                action(app, json!({ "action": "palette" }));
            }
        })
        .map_err(|e| e.to_string())
}

/// Registers the system wide shortcut and drops the old one. An empty text turns it off.
/// An invalid or taken shortcut returns an error and keeps the old one.
pub(crate) fn set_hotkey(app: &AppHandle, accelerator: &str) -> Result<(), String> {
    apply_hotkey(app, accelerator)?;
    refresh_menu(app);
    Ok(())
}

/// Rebuilds the menu so that the shortcut text matches the current shortcut.
fn refresh_menu(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let info = LAST_INFO.lock().ok().and_then(|g| g.clone()).unwrap_or_default();
    match build_menu(app, &info) {
        Ok(menu) => {
            if let Err(e) = tray.set_menu(Some(menu)) {
                tracing::warn!("could not update the menu: {e}");
            }
        }
        Err(e) => tracing::warn!("could not build the menu: {e}"),
    }
}

fn apply_hotkey(app: &AppHandle, accelerator: &str) -> Result<(), String> {
    let new = accelerator.trim();
    let mut current = HOTKEY.lock().map_err(|e| e.to_string())?;
    if current.as_deref().unwrap_or("") == new {
        return Ok(());
    }
    let gs = app.global_shortcut();
    let previous = current.take();
    if let Some(old) = &previous {
        let _ = gs.unregister(old.as_str());
    }
    if new.is_empty() {
        return Ok(());
    }
    match register(app, new) {
        Ok(()) => {
            *current = Some(new.to_owned());
            Ok(())
        }
        Err(e) => {
            // Put the old shortcut back, so a taken or invalid shortcut does not leave the app without one.
            if let Some(old) = previous
                && register(app, &old).is_ok()
            {
                *current = Some(old);
            }
            Err(format!("Could not use the shortcut {new}. {e}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info() -> TrayInfo {
        TrayInfo::default()
    }

    #[test]
    fn title_shows_unread_and_moon() {
        assert_eq!(title_text(&info()), "");
        assert_eq!(title_text(&TrayInfo { unread: 3, ..info() }), "3");
        let quiet = TrayInfo {
            unread: 3,
            quiet_active: true,
            ..info()
        };
        assert_eq!(title_text(&quiet), "\u{263E} 3");
        let only_moon = TrayInfo {
            quiet_active: true,
            ..info()
        };
        assert_eq!(title_text(&only_moon), "\u{263E}");
    }

    #[test]
    fn meeting_line_and_join() {
        assert_eq!(meeting_label(&info()), "No upcoming meetings");
        assert!(!can_join(&info()));
        let next = TrayInfo {
            next_title: Some("Standup".into()),
            next_time: Some("10:30".into()),
            next_link: Some("https://example.webex.com/meet/a".into()),
            ..info()
        };
        assert_eq!(meeting_label(&next), "Next: Standup, 10:30");
        assert!(can_join(&next));
        let no_link = TrayInfo {
            next_link: Some(String::new()),
            ..next
        };
        assert!(!can_join(&no_link));
    }

    #[test]
    fn info_reads_camel_case() {
        let parsed: TrayInfo = serde_json::from_str(
            r#"{"unread":2,"nextTitle":"A","quietEnabled":true}"#,
        )
        .unwrap();
        assert_eq!(parsed.unread, 2);
        assert_eq!(parsed.next_title.as_deref(), Some("A"));
        assert!(parsed.quiet_enabled);
        assert!(!parsed.quiet_active);
    }

    #[test]
    fn tooltip_counts_unread() {
        assert_eq!(tooltip(&info()), "rustyex");
        assert_eq!(tooltip(&TrayInfo { unread: 4, ..info() }), "rustyex, 4 unread");
        let focus = TrayInfo { unread: 1, focus_active: true, ..info() };
        assert_eq!(tooltip(&focus), "rustyex, 1 unread, focus mode");
        assert!(!info().focus_active);
    }
}
