//! Desktop notifications and the dock badge.

use rustyex_core::attention;
use rustyex_core::settings::Settings;
use rustyex_core::store::plain_preview;
use rustyex_core::{CoreEvent, MeetingView, MessageView, NotifyLevel, RoomView, Store};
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
/// The rustyex:// link of the last missed call notification with its time.
static LAST_MISSED: Mutex<Option<(String, Instant)>> = Mutex::new(None);
static FOCUS_HOOK: Once = Once::new();
/// True while the user has Do not disturb on. The UI sets it with `set_dnd`.
static DND: AtomicBool = AtomicBool::new(false);

pub(crate) fn set_dnd(active: bool) {
    DND.store(active, Ordering::Relaxed);
}

fn dnd() -> bool {
    DND.load(Ordering::Relaxed)
}

/// True after the UI reported its own unread count. The UI knows the archived and low priority
/// spaces, which live in local storage. From then on the UI count is the only source of the dock
/// badge, so the badge, the tray and the room list agree.
static UI_BADGE: AtomicBool = AtomicBool::new(false);

/// The dock badge for a count from the UI. 0 clears it.
pub(crate) fn badge_value(unread: u32) -> Option<i64> {
    (unread > 0).then_some(i64::from(unread))
}

/// Takes the unread count of the UI as the dock badge.
pub(crate) fn set_ui_badge(app: &AppHandle, unread: u32) {
    UI_BADGE.store(true, Ordering::Relaxed);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_badge_count(badge_value(unread));
    }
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

fn remember_missed(link: &str) {
    if let Ok(mut last) = LAST_MISSED.lock() {
        *last = Some((link.to_owned(), Instant::now()));
    }
}

/// Drops the link of the last missed call.
pub(crate) fn forget_missed() {
    if let Ok(mut last) = LAST_MISSED.lock() {
        *last = None;
    }
}

/// Returns the link of the last missed call once, if it is not older than `CLICK_WINDOW`.
fn take_recent_missed(now: Instant) -> Option<String> {
    let (link, at) = LAST_MISSED.lock().ok()?.take()?;
    (now.saturating_duration_since(at) <= CLICK_WINDOW).then_some(link)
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
            } else if let Some(link) = take_recent_missed(now) {
                crate::links::open(&handle, link);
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

/// Milliseconds since the Unix epoch.
fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// The type of an image by its first bytes. Only PNG and JPEG pass.
fn image_ext(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else {
        None
    }
}

/// Largest avatar that a notification loads.
const MAX_AVATAR: usize = 300 * 1024;

/// Loads the avatar of the sender into a fresh file. The system takes the file for the notification.
/// Returns None without the network, for a bad image or for any error.
async fn avatar_file(url: &str) -> Option<std::path::PathBuf> {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let bytes = crate::linkpreview::fetch_image_bytes(url, MAX_AVATAR).await.ok()?;
    let ext = image_ext(&bytes)?;
    let dir = std::env::temp_dir().join("rustyex-notify");
    std::fs::create_dir_all(&dir).ok()?;
    prune_avatars(&dir);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    let path = dir.join(format!("{}-{n}.{ext}", std::process::id()));
    std::fs::write(&path, bytes).ok()?;
    Some(path)
}

/// Deletes avatar files that are older than one hour.
fn prune_avatars(dir: &std::path::Path) {
    let limit = Duration::from_secs(3600);
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let old = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .is_some_and(|age| age > limit);
        if old {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Title and body of a message notification.
fn banner_text(room_title: &str, is_direct: bool, author: &str, preview: &str) -> (String, String) {
    if is_direct {
        (author.to_owned(), preview.to_owned())
    } else {
        (room_title.to_owned(), format!("{author}: {preview}"))
    }
}

/// Shows a desktop notification for a message from someone else.
/// Skipped when notifications are off, the room is muted, the room level blocks the message,
/// Do not disturb is on and the sender is no VIP, focus mode hides the space or the window has focus.
/// The notification is grouped per space. A mention or a VIP message asks for the time sensitive level.
pub(crate) fn notify(app: &AppHandle, store: &Store, message: &MessageView) {
    let settings = Settings::load().unwrap_or_default();
    if message.is_mine || !settings.notifications || main_window_focused(app) {
        return;
    }
    let Ok(Some((room_title, is_direct, muted))) = store.room_brief(&message.room_id) else {
        return;
    };
    let level = store.notify_level(&message.room_id).unwrap_or_default();
    let folder = store.room_prefs(&message.room_id).ok().and_then(|p| p.folder);
    let incoming = attention::Incoming {
        room_id: &message.room_id,
        folder: folder.as_deref(),
        is_direct,
        muted,
        level,
        author_id: Some(&message.author_id),
        mentions_me: message.mentions_me,
    };
    let Some(decision) = attention::decide(&settings, now_ms(), dnd(), &incoming) else {
        return;
    };
    let preview = plain_preview(&message.text, !message.files.is_empty());
    let (title, body) = banner_text(&room_title, is_direct, &message.author_name, &preview);
    let target = crate::reply::Target {
        room_id: message.room_id.clone(),
        message_id: message.id.clone(),
        parent_id: message.parent_id.clone(),
    };
    let avatar_url = message.author_avatar.clone();
    let app = app.clone();
    // The avatar loads in the background, so the event loop never waits for the network.
    tauri::async_runtime::spawn(async move {
        let avatar = match avatar_url {
            Some(url) => avatar_file(&url).await,
            None => None,
        };
        let banner = crate::reply::Banner {
            title,
            body,
            thread_id: decision.thread_id,
            time_sensitive: decision.time_sensitive,
            system_sound: crate::sound::use_system_default(&decision.sound),
            avatar,
        };
        post(&app, banner, target, &decision.sound);
    });
}

/// Posts the notification and plays the sound of the space.
fn post(app: &AppHandle, banner: crate::reply::Banner, target: crate::reply::Target, sound: &attention::Sound) {
    // A bundled app posts the notification itself. It has a Reply action and reports a click.
    // Without a bundle, or when the system refuses it, the plugin shows a plain notification.
    let plugin_app = app.clone();
    let (plugin_title, plugin_body) = (banner.title.clone(), banner.body.clone());
    let (room_id, message_id) = (target.room_id.clone(), target.message_id.clone());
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
    if !crate::reply::show(app, &banner, &target, fallback) {
        show_with_plugin();
    }
    if !banner.system_sound {
        crate::sound::play(sound);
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
    let labels = crate::shell::labels();
    let shown = app
        .notification()
        .builder()
        .title(crate::shell::fill(&labels.meeting_soon, &[("title", &meeting.title)]))
        .body(&labels.meeting_click)
        .show();
    match shown {
        Ok(()) => remember_meeting(&meeting.title, &meeting.web_link),
        Err(e) => tracing::warn!("could not show notification: {e}"),
    }
}

/// True when a missed call may show a notification. Do not disturb covers the quiet hours,
/// because the UI sends both with `set_dnd`.
pub(crate) fn missed_call_allowed(notifications: bool, dnd: bool) -> bool {
    notifications && !dnd
}

/// Shows a notification for a call that ended without an answer. The link is a rustyex:// link
/// to the direct space. A focus of the main window within 10 seconds opens it, because macOS
/// reports no click.
pub(crate) fn notify_missed_call(app: &AppHandle, title: &str, body: &str, link: Option<&str>) {
    if !missed_call_allowed(Settings::load().unwrap_or_default().notifications, dnd()) {
        return;
    }
    install_focus_hook(app);
    let link = link.and_then(crate::links::accept);
    match app.notification().builder().title(title).body(body).show() {
        Ok(()) => {
            if let Some(link) = link {
                remember_missed(&link);
            }
        }
        Err(e) => tracing::warn!("could not show notification: {e}"),
    }
}

/// True when the unread count of a space belongs in the dock badge and the tray count.
/// Muted spaces, spaces with notifications off and spaces that focus mode hides stay out.
fn counts_for_badge(s: &Settings, now: i64, r: &RoomView, level: NotifyLevel) -> bool {
    if r.muted || level == NotifyLevel::Off {
        return false;
    }
    !attention::focus_active(s, now)
        || attention::room_in_focus(s, r.folder.as_deref(), r.is_direct, r.person_id.as_deref())
}

/// Sets the dock badge to the unread count of all rooms that are not muted.
/// Focus mode keeps only the chosen folders and the direct spaces of VIP people.
pub(crate) fn update_badge(app: &AppHandle, store: &Store) {
    // The UI count wins once the UI reported it. See `set_ui_badge`.
    if UI_BADGE.load(Ordering::Relaxed) {
        return;
    }
    let settings = Settings::load().unwrap_or_default();
    let now = now_ms();
    let total: i64 = store
        .rooms()
        .map(|rooms| {
            rooms
                .iter()
                .filter(|r| {
                    let level = store.notify_level(&r.id).unwrap_or_default();
                    counts_for_badge(&settings, now, r, level)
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
    fn badge_is_empty_at_zero() {
        assert_eq!(badge_value(0), None);
        assert_eq!(badge_value(7), Some(7));
    }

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
    fn image_type_comes_from_the_first_bytes() {
        assert_eq!(image_ext(&[0x89, b'P', b'N', b'G', 1, 2]), Some("png"));
        assert_eq!(image_ext(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
        assert_eq!(image_ext(b"GIF89a"), None);
        assert_eq!(image_ext(b"<svg"), None);
        assert_eq!(image_ext(&[]), None);
    }

    #[test]
    fn direct_notification_shows_the_person_and_a_space_shows_its_title() {
        assert_eq!(banner_text("Team", true, "Ada", "hi"), ("Ada".into(), "hi".into()));
        assert_eq!(banner_text("Team", false, "Ada", "hi"), ("Team".into(), "Ada: hi".into()));
    }

    fn room(folder: Option<&str>, direct: bool, person: Option<&str>, muted: bool) -> RoomView {
        RoomView {
            id: "r".into(),
            title: "t".into(),
            is_direct: direct,
            folder: folder.map(str::to_owned),
            person_id: person.map(str::to_owned),
            muted,
            ..serde_json::from_str::<RoomView>(
                r#"{"id":"r","title":"t","isDirect":false,"teamId":null,"teamName":null,"lastActivity":null,"unreadCount":1,"pinned":false,"muted":false,"folder":null,"avatar":null,"lastMessage":null,"lastAuthor":null,"mentionCount":0,"isLocked":false,"description":null,"threadUnread":0,"personId":null,"personEmail":null,"creatorId":null,"isModerator":false,"myMembershipId":null}"#,
            )
            .unwrap()
        }
    }

    #[test]
    fn badge_follows_mute_level_and_focus() {
        let s = Settings::default();
        let work = room(Some("Work"), false, None, false);
        assert!(counts_for_badge(&s, 0, &work, NotifyLevel::All));
        assert!(!counts_for_badge(&s, 0, &work, NotifyLevel::Off));
        assert!(!counts_for_badge(&s, 0, &room(None, false, None, true), NotifyLevel::All));
        let focus = Settings {
            focus_enabled: true,
            focus_folders: vec!["Work".into()],
            vips: [("boss".to_string(), "Boss".to_string())].into(),
            ..Settings::default()
        };
        assert!(counts_for_badge(&focus, 0, &work, NotifyLevel::All));
        assert!(!counts_for_badge(&focus, 0, &room(Some("Home"), false, None, false), NotifyLevel::All));
        assert!(counts_for_badge(&focus, 0, &room(None, true, Some("boss"), false), NotifyLevel::All));
        let over = Settings { focus_until: Some(5), ..focus };
        assert!(counts_for_badge(&over, 10, &room(Some("Home"), false, None, false), NotifyLevel::All));
    }

    #[test]
    fn missed_call_opens_once_and_only_when_recent() {
        remember_missed("rustyex://space/r-2");
        assert_eq!(take_recent_missed(Instant::now()), Some("rustyex://space/r-2".into()));
        assert_eq!(take_recent_missed(Instant::now()), None);
        remember_missed("rustyex://space/r-2");
        assert_eq!(take_recent_missed(Instant::now() + Duration::from_secs(11)), None);
        remember_missed("rustyex://space/r-2");
        forget_missed();
        assert_eq!(take_recent_missed(Instant::now()), None);
    }

    #[test]
    fn missed_call_follows_notifications_and_dnd() {
        assert!(missed_call_allowed(true, false));
        assert!(!missed_call_allowed(false, false));
        assert!(!missed_call_allowed(true, true));
    }

    #[test]
    fn old_notification_is_dropped() {
        remember("room", "msg");
        assert_eq!(take_recent(Instant::now() + Duration::from_secs(11)), None);
    }
}
