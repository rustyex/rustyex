//! Window life cycle. Closing the window hides it, the dock icon shows it again, and the
//! window material.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, RunEvent, Window, WindowEvent};

/// The setting "Keep running after the window closes". On until the settings say otherwise.
static KEEP_RUNNING: AtomicBool = AtomicBool::new(true);

pub(crate) fn set_keep_running(on: bool) {
    KEEP_RUNNING.store(on, Ordering::Relaxed);
}

/// True when a close request must hide the window and keep the app running.
pub(crate) fn hides_on_close(label: &str, keep_running: bool) -> bool {
    label == "main" && keep_running
}

/// Handles the close button and Cmd+W. Cmd+Q and the menu bar Quit do not come here.
pub(crate) fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && hides_on_close(window.label(), KEEP_RUNNING.load(Ordering::Relaxed))
    {
        api.prevent_close();
        let _ = window.hide();
    }
}

/// A click on the dock icon shows the hidden window again.
pub(crate) fn on_run_event(app: &AppHandle, event: &RunEvent) {
    #[cfg(target_os = "macos")]
    if let RunEvent::Reopen {
        has_visible_windows: false,
        ..
    } = event
    {
        crate::notify::show_window(app);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, event);
}

/// The window material. macOS 26 and newer get the Liquid Glass material of AppKit
/// (NSGlassEffectView). Older versions fall back to the sidebar material. Tauri picks the
/// first one that the system supports.
pub(crate) fn window_effects(on: bool) -> Option<tauri::utils::config::WindowEffectsConfig> {
    on.then(|| {
        tauri::window::EffectsBuilder::new()
            .effects([
                tauri::window::Effect::LiquidGlassRegular,
                tauri::window::Effect::Sidebar,
            ])
            .state(tauri::window::EffectState::FollowsWindowActiveState)
            .build()
    })
}

/// Turns the window material on or off. The page must draw a transparent background in
/// the areas that should show it.
pub(crate) fn set_vibrancy(app: &AppHandle, on: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    window
        .set_effects(window_effects(on))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_main_window_hides() {
        assert!(hides_on_close("main", true));
        assert!(!hides_on_close("main", false));
        assert!(!hides_on_close("other", true));
    }

    #[test]
    fn material_is_glass_with_a_sidebar_fallback() {
        use tauri::window::Effect;
        let config = window_effects(true).expect("material on");
        assert_eq!(config.effects, vec![Effect::LiquidGlassRegular, Effect::Sidebar]);
        assert!(window_effects(false).is_none());
    }

    #[test]
    fn flag_follows_the_setting() {
        set_keep_running(false);
        assert!(!KEEP_RUNNING.load(Ordering::Relaxed));
        set_keep_running(true);
        assert!(KEEP_RUNNING.load(Ordering::Relaxed));
    }
}
