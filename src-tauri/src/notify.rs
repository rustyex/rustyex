//! Desktop notifications and the dock badge.

use rustyex_core::settings::Settings;
use rustyex_core::store::plain_preview;
use rustyex_core::{CoreEvent, MeetingView, MessageView, NotifyLevel, Store};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, Once};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_notification::NotificationExt;

/// A click on a notification is not reported on macOS. The fallback opens the last notified
/// message when the window gets focus within this time.
const CLICK_WINDOW: Duration = Duration::from_secs(10);

static LAST_NOTIFIED: Mutex<Option<(String, String, Instant)>> = Mutex::new(None);
/// The last meeting reminder with its title, join link and time.
static LAST_MEETING: Mutex<Option<(String, String, Instant)>> = Mutex::new(None);
static FOCUS_HOOK: Once = Once::new();
/// True while the user has Do not disturb on. The UI sets it with `set_dnd`.
static DND: AtomicBool = AtomicBool::new(false);

pub(crate) fn set_dnd(active: bool) {
    DND.store(active, Ordering::Relaxed);
}

fn dnd() -> bool {
    DND.load(Ordering::Relaxed)
}

fn remember(room_id: &str, message_id: &str) {
    if let Ok(mut last) = LAST_NOTIFIED.lock() {
        *last = Some((room_id.to_owned(), message_id.to_owned(), Instant::now()));
    }
}

/// Returns the last notified message once, if it is not older than `CLICK_WINDOW`.
fn take_recent(now: Instant) -> Option<(String, String)> {
    let (room, message, at) = LAST_NOTIFIED.lock().ok()?.take()?;
    (now.saturating_duration_since(at) <= CLICK_WINDOW).then_some((room, message))
}

fn remember_meeting(title: &str, web_link: &str) {
    if let Ok(mut last) = LAST_MEETING.lock() {
        *last = Some((title.to_owned(), web_link.to_owned(), Instant::now()));
    }
}

/// Returns the last reminded meeting once, if it is not older than `CLICK_WINDOW`.
fn take_recent_meeting(now: Instant) -> Option<(String, String)> {
    let (title, link, at) = LAST_MEETING.lock().ok()?.take()?;
    (now.saturating_duration_since(at) <= CLICK_WINDOW).then_some((title, link))
}

/// Brings the window to the front.
pub(crate) fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Tells the UI to open a message and brings the window to the front.
fn open_message(app: &AppHandle, room_id: String, message_id: String) {
    show_window(app);
    let _ = app.emit(
        "core-event",
        CoreEvent::OpenMessage {
            room_id,
            message_id,
        },
    );
}

/// Watches the focus of the main window once. A focus within 10 seconds of a meeting reminder joins the meeting.
/// A focus within 10 seconds of a message notification opens the message.
fn install_focus_hook(app: &AppHandle) {
    FOCUS_HOOK.call_once(|| {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let handle = app.clone();
        window.on_window_event(move |event| {
            let WindowEvent::Focused(true) = event else {
                return;
            };
            let now = Instant::now();
            if let Some((title, web_link)) = take_recent_meeting(now) {
                let _ = handle.emit("core-event", CoreEvent::JoinMeeting { title, web_link });
            } else if let Some((room_id, message_id)) = take_recent(now) {
                open_message(&handle, room_id, message_id);
            }
        });
    });
}

fn main_window_focused(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_focused().ok())
        .unwrap_or(false)
}

/// Shows a desktop notification for a message from someone else.
/// Skipped when notifications are off, the room is muted, the room level blocks the message
/// or the window has focus.
pub(crate) fn notify(app: &AppHandle, store: &Store, message: &MessageView) {
    if message.is_mine
        || dnd()
        || !Settings::load().unwrap_or_default().notifications
        || main_window_focused(app)
    {
        return;
    }
    let Ok(Some((room_title, is_direct, muted))) = store.room_brief(&message.room_id) else {
        return;
    };
    let level = store.notify_level(&message.room_id).unwrap_or_default();
    if !level.allows(muted, is_direct, message.mentions_me) {
        return;
    }
    let preview = plain_preview(&message.text, !message.files.is_empty());
    let (title, body) = if is_direct {
        (message.author_name.clone(), preview)
    } else {
        (room_title, format!("{}: {preview}", message.author_name))
    };
    let target = crate::reply::Target {
        room_id: message.room_id.clone(),
        message_id: message.id.clone(),
        parent_id: message.parent_id.clone(),
    };
    // A bundled app posts the notification itself. It has a Reply action and reports a click.
    // Without a bundle, or when the system refuses it, the plugin shows a plain notification.
    let plugin_app = app.clone();
    let (plugin_title, plugin_body) = (title.clone(), body.clone());
    let (room_id, message_id) = (message.room_id.clone(), message.id.clone());
    let show_with_plugin = move || {
        install_focus_hook(&plugin_app);
        match plugin_app
            .notification()
            .builder()
            .title(&plugin_title)
            .body(&plugin_body)
            .show()
        {
            Ok(()) => remember(&room_id, &message_id),
            Err(e) => tracing::warn!("could not show notification: {e}"),
        }
    };
    let fallback = show_with_plugin.clone();
    if !crate::reply::show(app, &title, &body, &target, fallback) {
        show_with_plugin();
    }
}

/// Opens a message after a click on a native notification.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn open_message_from_reply(app: &AppHandle, room_id: String, message_id: String) {
    open_message(app, room_id, message_id);
}

/// Shows a short notification without an action.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn show_plain(app: &AppHandle, title: &str, body: &str) {
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        tracing::warn!("could not show notification: {e}");
    }
}

/// Shows a desktop notification for a meeting that starts in about one minute.
/// Skipped when notifications are off, Do not disturb is on or the window has focus.
/// A focus within 10 seconds of the notification joins the meeting in rustyex.
pub(crate) fn notify_meeting(app: &AppHandle, meeting: &MeetingView) {
    if dnd() || !Settings::load().unwrap_or_default().notifications || main_window_focused(app) {
        return;
    }
    install_focus_hook(app);
    let shown = app
        .notification()
        .builder()
        .title(format!("{} starts in 1 minute", meeting.title))
        .body("Click to join in rustyex.")
        .show();
    match shown {
        Ok(()) => remember_meeting(&meeting.title, &meeting.web_link),
        Err(e) => tracing::warn!("could not show notification: {e}"),
    }
}

/// Sets the dock badge to the unread count of all rooms that are not muted.
pub(crate) fn update_badge(app: &AppHandle, store: &Store) {
    let total: i64 = store
        .rooms()
        .map(|rooms| {
            rooms
                .iter()
                .filter(|r| {
                    !r.muted && store.notify_level(&r.id).unwrap_or_default() != NotifyLevel::Off
                })
                .map(|r| i64::from(r.unread_count))
                .sum()
        })
        .unwrap_or(0);
    set_badge(app, total);
}

pub(crate) fn set_badge(app: &AppHandle, total: i64) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_badge_count((total > 0).then_some(total));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_notification_opens_once() {
        remember("room", "msg");
        assert_eq!(
            take_recent(Instant::now()),
            Some(("room".into(), "msg".into()))
        );
        assert_eq!(take_recent(Instant::now()), None);
    }

    #[test]
    fn meeting_joins_once_and_only_when_recent() {
        remember_meeting("Standup", "https://example.webex.com/meet/a");
        assert_eq!(
            take_recent_meeting(Instant::now()),
            Some(("Standup".into(), "https://example.webex.com/meet/a".into()))
        );
        assert_eq!(take_recent_meeting(Instant::now()), None);
        remember_meeting("Standup", "https://example.webex.com/meet/a");
        assert_eq!(
            take_recent_meeting(Instant::now() + Duration::from_secs(11)),
            None
        );
    }

    #[test]
    fn old_notification_is_dropped() {
        remember("room", "msg");
        assert_eq!(take_recent(Instant::now() + Duration::from_secs(11)), None);
    }
}
