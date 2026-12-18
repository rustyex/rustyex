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
    /// Texts in the UI language. An older UI sends none and the menu shows English.
    pub labels: TrayLabels,
}

/// Texts of the menu, the tooltip and the notifications that Rust shows. The UI translates them.
/// Placeholders such as {title} are filled here.
#[derive(Debug, Clone, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct TrayLabels {
    pub open: String,
    pub join: String,
    pub new_message: String,
    pub palette: String,
    pub quiet: String,
    pub focus: String,
    pub quit: String,
    /// "Next: {title}, {time}"
    pub next: String,
    /// "Next: {title}"
    pub next_untimed: String,
    pub no_meetings: String,
    /// "{n} unread"
    pub unread: String,
    pub focus_on: String,
    /// "{title} starts in 1 minute"
    pub meeting_soon: String,
    pub meeting_click: String,
    pub reminder: String,
    pub reminder_missed: String,
    pub message_deleted: String,
    pub reply_failed: String,
}

impl Default for TrayLabels {
    fn default() -> Self {
        let s = |t: &str| t.to_owned();
        Self {
            open: s("Open rustyex"),
            join: s("Join the meeting"),
            new_message: s("New message"),
            palette: s("Command palette"),
            quiet: s("Quiet hours"),
            focus: s("Focus mode"),
            quit: s("Quit rustyex"),
            next: s("Next: {title}, {time}"),
            next_untimed: s("Next: {title}"),
            no_meetings: s("No upcoming meetings"),
            unread: s("{n} unread"),
            focus_on: s("focus mode"),
            meeting_soon: s("{title} starts in 1 minute"),
            meeting_click: s("Click to join in rustyex."),
            reminder: s("Reminder"),
            reminder_missed: s("Missed reminder"),
            message_deleted: s("Message deleted"),
            reply_failed: s("Reply not sent"),
        }
    }
}

/// Fills placeholders such as {title} in one pass. A value that holds a placeholder stays as it is.
pub(crate) fn fill(template: &str, vars: &[(&str, &str)]) -> String {
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(start) = rest.find('{') {
        out.push_str(&rest[..start]);
        let tail = &rest[start..];
        let hit = tail.find('}').and_then(|end| {
            let name = &tail[1..end];
            vars.iter().find(|(k, _)| *k == name).map(|(_, v)| (end, *v))
        });
        match hit {
            Some((end, value)) => {
                out.push_str(value);
                rest = &tail[end + 1..];
            }
            None => {
                out.push('{');
                rest = &tail[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// The texts from the last update of the UI. English before the first update.
pub(crate) fn labels() -> TrayLabels {
    LAST_INFO
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|i| i.labels.clone()))
        .unwrap_or_default()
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
    let l = &info.labels;
    match (&info.next_title, &info.next_time) {
        (Some(title), Some(time)) => fill(&l.next, &[("title", title), ("time", time)]),
        (Some(title), None) => fill(&l.next_untimed, &[("title", title)]),
        _ => l.no_meetings.clone(),
    }
}

/// True when the menu can offer Join.
pub(crate) fn can_join(info: &TrayInfo) -> bool {
    info.next_title.is_some() && info.next_link.as_deref().is_some_and(|l| !l.is_empty())
}

fn tooltip(info: &TrayInfo) -> String {
    let mut parts = vec!["rustyex".to_owned()];
    if info.unread > 0 {
        parts.push(fill(&info.labels.unread, &[("n", &info.unread.to_string())]));
    }
    if info.focus_active {
        parts.push(info.labels.focus_on.clone());
    }
    parts.join(", ")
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
    let l = &info.labels;
    let open = MenuItem::with_id(app, "open", &l.open, true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", meeting_label(info), false, None::<&str>)?;
    let join = MenuItem::with_id(app, "join", &l.join, can_join(info), None::<&str>)?;
    let new = MenuItem::with_id(app, "new", &l.new_message, true, None::<&str>)?;
    let palette = MenuItem::with_id(app, "palette", &l.palette, true, hotkey)?;
    let quiet = CheckMenuItem::with_id(
        app,
        "quiet",
        &l.quiet,
        true,
        info.quiet_enabled,
        None::<&str>,
    )?;
    let focus = CheckMenuItem::with_id(
        app,
        "focus",
        &l.focus,
        true,
        info.focus_active,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", &l.quit, true, None::<&str>)?;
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
    // macOS draws menu bar items as flat template images in the color of the bar.
    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_templated(tauri::include_image!("./icons/tray-template.png"));
    }
    #[cfg(not(target_os = "macos"))]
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
        assert_eq!(tooltip(&TrayInfo { unread: 2, focus_active: true, ..info() }), "rustyex, 2 unread, focus mode");
        assert_eq!(tooltip(&info()), "rustyex");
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

    #[test]
    fn fill_replaces_known_placeholders_once() {
        assert_eq!(fill("Next: {title}, {time}", &[("title", "A {time}"), ("time", "9:00")]), "Next: A {time}, 9:00");
        assert_eq!(fill("{x} and {", &[]), "{x} and {");
        assert_eq!(fill("{n} ungelesen", &[("n", "4")]), "4 ungelesen");
    }

    #[test]
    fn labels_from_the_ui_win() {
        let labels: TrayLabels = serde_json::from_str(r#"{"next":"Als Nächstes: {title}, {time}","noMeetings":"Keine Meetings"}"#).unwrap();
        assert_eq!(labels.quit, "Quit rustyex");
        let de = TrayInfo { labels, ..info() };
        assert_eq!(meeting_label(&de), "Keine Meetings");
        let next = TrayInfo { next_title: Some("Daily".into()), next_time: Some("10:30".into()), ..de };
        assert_eq!(meeting_label(&next), "Als Nächstes: Daily, 10:30");
    }
}
