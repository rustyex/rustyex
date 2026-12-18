//! The small window of an incoming call. It sits at the bottom right of the screen with the cursor.
//! The main window owns the call. It sends the caller to this window with the event "incoming-call"
//! and gets the choice back with the event "incoming-action".

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

/// The window label. The capability file incoming.json matches it.
pub(crate) const LABEL: &str = "incoming";
/// Size of the window in logical px.
pub(crate) const WIDTH: f64 = 360.0;
pub(crate) const HEIGHT: f64 = 132.0;
/// Space between the window and the edges of the work area in logical px.
pub(crate) const MARGIN: f64 = 16.0;

/// A rectangle in physical px, as the work area of a monitor.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Area {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// The top left corner of the window in physical px. The window sits at the bottom right of
/// the work area with the margin. It never starts left of or above the work area.
pub(crate) fn place(area: Area, scale: f64) -> (i32, i32) {
    let scale = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    let px = |v: f64| (v * scale).round() as i64;
    let right = i64::from(area.x) + i64::from(area.width);
    let bottom = i64::from(area.y) + i64::from(area.height);
    let x = (right - px(WIDTH) - px(MARGIN)).max(i64::from(area.x));
    let y = (bottom - px(HEIGHT) - px(MARGIN)).max(i64::from(area.y));
    (clamp_i32(x), clamp_i32(y))
}

fn clamp_i32(v: i64) -> i32 {
    v.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
}

/// The work area and scale of the monitor with the cursor. Falls back to the primary monitor.
fn target_monitor(app: &AppHandle) -> Option<(Area, f64)> {
    let under_cursor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten());
    let monitor = under_cursor.or_else(|| app.primary_monitor().ok().flatten())?;
    let work = monitor.work_area();
    let area = Area {
        x: work.position.x,
        y: work.position.y,
        width: work.size.width,
        height: work.size.height,
    };
    Some((area, monitor.scale_factor()))
}

/// Opens the window. An open window stays as it is, because show would take the focus.
pub(crate) fn open(app: &AppHandle) -> Result<(), String> {
    if app.get_webview_window(LABEL).is_some() {
        return Ok(());
    }
    let spot = target_monitor(app).map(|(area, scale)| (place(area, scale), scale));
    let mut builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?incoming=1".into()))
        .title("rustyex")
        .inner_size(WIDTH, HEIGHT)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible_on_all_workspaces(true);
    if let Some(((x, y), scale)) = spot {
        // The builder takes logical px. On macOS the global logical space matches the points of
        // each screen. The other systems get the exact physical place after the build.
        builder = builder.position(f64::from(x) / scale, f64::from(y) / scale);
    }
    #[cfg(target_os = "macos")]
    {
        let reduced = rustyex_core::settings::Settings::load()
            .map(|s| s.reduce_transparency)
            .unwrap_or(false);
        builder = builder.transparent(true).shadow(true);
        if !reduced {
            builder = builder.effects(
                tauri::window::EffectsBuilder::new()
                    .effects([tauri::window::Effect::HudWindow])
                    .state(tauri::window::EffectState::Active)
                    .radius(16.0)
                    .build(),
            );
        }
    }
    let window = builder.build().map_err(|e| e.to_string())?;
    // Only the buttons end the call. Cmd+W or Alt+F4 would leave the main window with a window
    // that it thinks is open. `close` uses destroy, which skips this check.
    window.on_window_event(|event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
        }
    });
    #[cfg(not(target_os = "macos"))]
    if let Some(((x, y), _)) = spot {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
    Ok(())
}

/// Closes the window. With focus_main the main window comes to the front, for example after
/// the user answered the call in the small window.
pub(crate) fn close(app: &AppHandle, focus_main: bool) {
    if let Some(window) = app.get_webview_window(LABEL) {
        // destroy removes the label at once, so the next call can open a new window.
        let _ = window.destroy();
    }
    if focus_main {
        // The focus comes from the answer. It must not open the space of an older missed call.
        crate::notify::forget_missed();
        crate::notify::show_window(app);
    }
}

/// The attention request of the main window. Critical bounces the dock icon on macOS until the
/// app is active and flashes the taskbar button on Windows. None stops it.
pub(crate) fn attention_kind(on: bool) -> Option<tauri::UserAttentionType> {
    on.then_some(tauri::UserAttentionType::Critical)
}

/// Starts or stops the dock bounce and the taskbar flash.
pub(crate) fn set_attention(app: &AppHandle, on: bool) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.request_user_attention(attention_kind(on));
    }
}

/// Opens the incoming call window. The command is async, because a window built in a sync
/// command blocks the main thread on Windows.
#[tauri::command]
pub async fn open_incoming_window(app: AppHandle) -> Result<(), String> {
    open(&app)
}

/// Closes the incoming call window.
#[tauri::command]
pub fn close_incoming_window(app: AppHandle, focus_main: bool) {
    close(&app, focus_main);
}

/// Starts or stops the dock bounce while a call rings.
#[tauri::command]
pub fn set_call_attention(app: AppHandle, on: bool) {
    set_attention(&app, on);
}

/// Shows the notification of a missed call. The link opens the direct space after a click.
#[tauri::command]
pub fn notify_missed_call(app: AppHandle, title: String, body: String, link: Option<String>) {
    crate::notify::notify_missed_call(&app, &title, &body, link.as_deref());
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Area = Area { x: 0, y: 25, width: 1440, height: 875 };

    #[test]
    fn sits_at_the_bottom_right_with_a_margin() {
        assert_eq!(place(AREA, 1.0), (1440 - 360 - 16, 25 + 875 - 132 - 16));
    }

    #[test]
    fn scales_size_and_margin_on_hidpi() {
        let area = Area { x: 0, y: 50, width: 2880, height: 1750 };
        assert_eq!(place(area, 2.0), (2880 - 720 - 32, 50 + 1750 - 264 - 32));
    }

    #[test]
    fn follows_a_second_monitor_with_negative_origin() {
        let area = Area { x: -1920, y: -200, width: 1920, height: 1040 };
        assert_eq!(place(area, 1.0), (-1920 + 1920 - 376, -200 + 1040 - 148));
    }

    #[test]
    fn stays_inside_a_tiny_work_area() {
        let area = Area { x: 10, y: 20, width: 100, height: 50 };
        assert_eq!(place(area, 1.0), (10, 20));
    }

    #[test]
    fn bad_scale_counts_as_one() {
        assert_eq!(place(AREA, 0.0), place(AREA, 1.0));
        assert_eq!(place(AREA, f64::NAN), place(AREA, 1.0));
    }

    #[test]
    fn attention_is_critical_while_ringing() {
        assert!(matches!(attention_kind(true), Some(tauri::UserAttentionType::Critical)));
        assert!(attention_kind(false).is_none());
    }
}

/// Debug builds only. With RUSTYEX_TEST_INCOMING set, the main window gets a fake incoming call
/// after a short wait, and again every 60 seconds. It checks the incoming window without a caller.
#[cfg(debug_assertions)]
pub fn start_test_incoming(app: &AppHandle) {
    use tauri::Emitter;
    let Ok(name) = std::env::var("RUSTYEX_TEST_INCOMING") else { return };
    let name = if name.trim().is_empty() || name == "1" { "Test caller".to_string() } else { name };
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(12));
        let _ = app.emit_to("main", "test-incoming", name.clone());
        std::thread::sleep(std::time::Duration::from_secs(48));
    });
}
