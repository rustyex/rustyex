//! Inline reply from a notification.
//!
//! The Tauri notification plugin cannot show a text field on macOS. Its actions work on mobile only.
//! This module posts the message notification itself with UNUserNotificationCenter. The notification
//! has a Reply action with a text field. The reply goes to the outbox of the right space.
//! A click on the notification opens the message.
//!
//! The target is part of the notification identifier. The pure functions at the top run on every platform.
//! The native part runs on macOS only and only inside an app bundle. A plain `cargo run` has no bundle,
//! so `show` returns false and the caller falls back to the plugin.
//!
//! On Linux and Windows the plugin shows the notification with a Reply button and reports clicks.
//! These systems have no text field in a notification, so Reply opens the message in rustyex.

// Only the macOS bridge calls some pure functions outside the tests.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::sync::OnceLock;
use tauri::AppHandle;

/// Category of a message notification. It carries the Reply action.
pub(crate) const CATEGORY: &str = "rustyex.message";
/// Identifier of the Reply action.
pub(crate) const REPLY_ACTION: &str = "rustyex.reply";
/// The longest reply that the outbox accepts. Webex limits a message to 7439 bytes.
const MAX_REPLY_BYTES: usize = 7000;
const ID_PREFIX: &str = "rustyex";

static APP: OnceLock<AppHandle> = OnceLock::new();

/// The message that a notification is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Target {
    pub room_id: String,
    pub message_id: String,
    /// Set when the message is a reply in a thread. A reply then goes into the same thread.
    pub parent_id: Option<String>,
}

/// Builds the notification identifier for a message.
pub(crate) fn encode_target(t: &Target) -> String {
    format!(
        "{ID_PREFIX}|{}|{}|{}",
        t.room_id,
        t.message_id,
        t.parent_id.as_deref().unwrap_or("")
    )
}

/// Reads a notification identifier. Returns None for an identifier that rustyex did not make.
pub(crate) fn decode_target(id: &str) -> Option<Target> {
    let mut parts = id.split('|');
    if parts.next()? != ID_PREFIX {
        return None;
    }
    let room_id = parts.next()?.to_owned();
    let message_id = parts.next()?.to_owned();
    let parent = parts.next()?;
    if parts.next().is_some() || room_id.is_empty() || message_id.is_empty() {
        return None;
    }
    Some(Target {
        room_id,
        message_id,
        parent_id: (!parent.is_empty()).then(|| parent.to_owned()),
    })
}

/// Trims the text of a reply. Returns None for an empty reply. Cuts at the limit on a character border.
pub(crate) fn clean_reply(text: &str) -> Option<String> {
    let t = text.trim();
    if t.is_empty() {
        return None;
    }
    if t.len() <= MAX_REPLY_BYTES {
        return Some(t.to_owned());
    }
    let mut end = MAX_REPLY_BYTES;
    while !t.is_char_boundary(end) {
        end -= 1;
    }
    Some(t[..end].trim_end().to_owned())
}

/// What the user did with a notification.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Response {
    Reply { target: Target, text: String },
    Open { target: Target },
}

/// Maps the action of a response to what rustyex does. A dismissed notification and unknown actions give None.
pub(crate) fn classify(action: &str, text: Option<&str>, identifier: &str) -> Option<Response> {
    let target = decode_target(identifier)?;
    if action == REPLY_ACTION {
        let text = clean_reply(text?)?;
        return Some(Response::Reply { target, text });
    }
    // The system name of the default action, a click on the notification.
    (action == "com.apple.UNNotificationDefaultActionIdentifier").then_some(Response::Open { target })
}

/// The action that the notification plugin reports for a click on the notification itself.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub(crate) const TAP_ACTION: &str = "tap";
/// The key in the extra data of a plugin notification that holds the identifier.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub(crate) const TARGET_KEY: &str = "rustyexTarget";

/// Maps an action that the notification plugin reports to what rustyex does.
/// Reply without text opens the message, because the notification had no text field.
#[cfg_attr(target_os = "macos", allow(dead_code))]
pub(crate) fn classify_plugin(action: &str, text: Option<&str>, identifier: &str) -> Option<Response> {
    let target = decode_target(identifier)?;
    match action {
        REPLY_ACTION => Some(match text.and_then(clean_reply) {
            Some(text) => Response::Reply { target, text },
            None => Response::Open { target },
        }),
        TAP_ACTION => Some(Response::Open { target }),
        _ => None,
    }
}

/// Queues the reply in the outbox of the logged in account.
async fn deliver(app: &AppHandle, target: &Target, text: &str) -> Result<(), String> {
    use tauri::Manager;
    let state = app.state::<crate::state::AppState>();
    let engine = state
        .engine
        .read()
        .await
        .clone()
        .ok_or_else(|| "not logged in".to_string())?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("outbox");
    engine
        .queue_message(
            &dir,
            &target.room_id,
            target.parent_id.as_deref(),
            text,
            Vec::new(),
            None,
        )
        .await
        .map_err(|e| e.to_string())?;
    engine.ensure_outbox_worker();
    Ok(())
}

/// Runs a response of the user. Called from the delegate on any thread.
fn handle(response: Response) {
    let Some(app) = APP.get().cloned() else {
        return;
    };
    match response {
        Response::Open { target } => {
            crate::notify::open_message_from_reply(&app, target.room_id, target.message_id);
        }
        Response::Reply { target, text } => {
            tauri::async_runtime::spawn(async move {
                if let Err(e) = deliver(&app, &target, &text).await {
                    tracing::warn!("inline reply failed: {e}");
                    crate::notify::show_plain(&app, &crate::shell::labels().reply_failed, &e);
                }
            });
        }
    }
}

/// What a message notification shows besides the Reply action.
#[derive(Debug, Clone, Default)]
pub(crate) struct Banner {
    pub title: String,
    pub body: String,
    /// The system groups notifications with the same thread id. It is the space id.
    pub thread_id: String,
    /// Asks for the time sensitive level. An app without the entitlement gets the normal level.
    pub time_sensitive: bool,
    /// The notification carries the default system sound. When false, it is silent and rustyex plays the sound.
    pub system_sound: bool,
    /// An image file of the sender. The system takes the file, so it is a fresh copy for each notification.
    pub avatar: Option<std::path::PathBuf>,
}

/// The notification functions of one platform.
trait ReplyNotifier {
    /// Shows a message notification with a Reply action. Returns false when it cannot.
    fn show(
        app: &AppHandle,
        banner: &Banner,
        identifier: &str,
        fallback: impl Fn() + Send + Sync + 'static,
    ) -> bool;
}

/// Posts the notification with UNUserNotificationCenter. It has a text field for the reply.
#[cfg(target_os = "macos")]
struct UserNotifications;

#[cfg(target_os = "macos")]
impl ReplyNotifier for UserNotifications {
    fn show(
        _app: &AppHandle,
        banner: &Banner,
        identifier: &str,
        fallback: impl Fn() + Send + Sync + 'static,
    ) -> bool {
        mac::show(banner, identifier, fallback)
    }
}

/// Posts the notification with the Tauri plugin. On Linux the plugin talks to the notification
/// server over D-Bus. Servers that show no buttons still report a click.
#[cfg(not(target_os = "macos"))]
struct PluginNotifier;

#[cfg(not(target_os = "macos"))]
impl ReplyNotifier for PluginNotifier {
    fn show(
        app: &AppHandle,
        banner: &Banner,
        identifier: &str,
        _fallback: impl Fn() + Send + Sync + 'static,
    ) -> bool {
        use tauri_plugin_notification::{Action, ActionType, NotificationExt};
        static INSTALL: std::sync::Once = std::sync::Once::new();
        INSTALL.call_once(|| {
            let n = app.notification();
            let reply = Action::builder(REPLY_ACTION, "Reply").build();
            let kind = ActionType::builder(CATEGORY).actions(vec![reply]).build();
            if let Err(e) = n.register_action_types(vec![kind]) {
                tracing::warn!("could not register the notification actions: {e}");
            }
            let _ = n.on_action(|performed| {
                let id = performed
                    .notification()
                    .and_then(|n| n.extra().get(TARGET_KEY))
                    .and_then(|v| v.as_str());
                if let Some(r) =
                    id.and_then(|id| classify_plugin(performed.action_id(), performed.input_value(), id))
                {
                    handle(r);
                }
            });
        });
        match app
            .notification()
            .builder()
            .title(&banner.title)
            .body(&banner.body)
            .action_type_id(CATEGORY)
            .extra(TARGET_KEY, identifier)
            .show()
        {
            Ok(()) => true,
            Err(e) => {
                tracing::warn!("could not show notification: {e}");
                false
            }
        }
    }
}

#[cfg(target_os = "macos")]
type Platform = UserNotifications;
#[cfg(not(target_os = "macos"))]
type Platform = PluginNotifier;

/// Shows a message notification with a Reply action. Returns false when the native path is not available.
/// The caller then uses the plugin without actions. `fallback` runs when the system refuses the notification later.
pub(crate) fn show(
    app: &AppHandle,
    banner: &Banner,
    target: &Target,
    fallback: impl Fn() + Send + Sync + 'static,
) -> bool {
    let _ = APP.set(app.clone());
    Platform::show(app, banner, &encode_target(target), fallback)
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{Banner, CATEGORY, REPLY_ACTION, classify, handle};
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObjectProtocol, ProtocolObject};
    use objc2::{AnyThread, define_class, msg_send};
    use objc2_foundation::{NSArray, NSBundle, NSError, NSObject, NSSet, NSString, NSURL};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationAction,
        UNNotificationActionOptions, UNNotificationAttachment, UNNotificationCategory,
        UNNotificationCategoryOptions, UNNotificationInterruptionLevel, UNNotificationRequest, UNNotificationResponse, UNNotificationSound,
        UNTextInputNotificationAction, UNTextInputNotificationResponse, UNUserNotificationCenter,
        UNUserNotificationCenterDelegate,
    };
    use std::sync::Once;

    define_class!(
        // The center keeps a weak reference. install() leaks one instance for the life of the app.
        #[unsafe(super(NSObject))]
        #[name = "RustyexNotificationDelegate"]
        #[ivars = ()]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl UNUserNotificationCenterDelegate for Delegate {
            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did_receive(
                &self,
                _center: &UNUserNotificationCenter,
                response: &UNNotificationResponse,
                completion: &block2::DynBlock<dyn Fn()>,
            ) {
                let action = response.actionIdentifier().to_string();
                let identifier = response.notification().request().identifier().to_string();
                let any: &AnyObject = response.as_ref();
                let text = any
                    .downcast_ref::<UNTextInputNotificationResponse>()
                    .map(|r| r.userText().to_string());
                if let Some(r) = classify(&action, text.as_deref(), &identifier) {
                    handle(r);
                }
                completion.call(());
            }
        }
    );

    /// True when the process runs from an app bundle. The notification center needs one.
    fn in_bundle() -> bool {
        let bundle = NSBundle::mainBundle();
        bundle.bundleIdentifier().is_some() && bundle.bundlePath().to_string().ends_with(".app")
    }

    static INSTALL: Once = Once::new();

    /// Sets the delegate and the category once.
    fn install(center: &UNUserNotificationCenter) {
        INSTALL.call_once(|| {
            let delegate: Retained<Delegate> = unsafe { msg_send![super(Delegate::alloc().set_ivars(())), init] };
            center.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
            // The center holds the delegate weakly. Leak this one reference on purpose.
            std::mem::forget(delegate);

            let reply = UNTextInputNotificationAction::actionWithIdentifier_title_options_textInputButtonTitle_textInputPlaceholder(
                &NSString::from_str(REPLY_ACTION),
                &NSString::from_str("Reply"),
                UNNotificationActionOptions::empty(),
                &NSString::from_str("Send"),
                &NSString::from_str("Message"),
            );
            let actions: Retained<NSArray<UNNotificationAction>> =
                NSArray::from_retained_slice(&[Retained::into_super(reply)]);
            let category = UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
                &NSString::from_str(CATEGORY),
                &actions,
                &NSArray::new(),
                UNNotificationCategoryOptions::empty(),
            );
            center.setNotificationCategories(&NSSet::from_retained_slice(&[category]));

            let ask = RcBlock::new(|granted: objc2::runtime::Bool, _e: *mut NSError| {
                if !granted.as_bool() {
                    tracing::info!("notification permission was not granted");
                }
            });
            center.requestAuthorizationWithOptions_completionHandler(
                UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound | UNAuthorizationOptions::Badge,
                &ask,
            );
        });
    }

    pub(super) fn show(banner: &Banner, identifier: &str, fallback: impl Fn() + Send + Sync + 'static) -> bool {
        if !in_bundle() {
            return false;
        }
        let center = UNUserNotificationCenter::currentNotificationCenter();
        install(&center);
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(&banner.title));
        content.setBody(&NSString::from_str(&banner.body));
        content.setCategoryIdentifier(&NSString::from_str(CATEGORY));
        if !banner.thread_id.is_empty() {
            content.setThreadIdentifier(&NSString::from_str(&banner.thread_id));
        }
        if banner.time_sensitive {
            // Without the Time Sensitive Notifications entitlement the system keeps the normal level.
            content.setInterruptionLevel(UNNotificationInterruptionLevel::TimeSensitive);
        }
        if banner.system_sound {
            content.setSound(Some(&UNNotificationSound::defaultSound()));
        }
        if let Some(path) = &banner.avatar {
            let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
            // A file that the system refuses leaves the notification without an image.
            if let Ok(attachment) = unsafe {
                UNNotificationAttachment::attachmentWithIdentifier_URL_options_error(
                    &NSString::from_str("avatar"),
                    &url,
                    None,
                )
            } {
                content.setAttachments(&NSArray::from_retained_slice(&[attachment]));
            }
        }
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &NSString::from_str(identifier),
            &content,
            None,
        );
        let done = RcBlock::new(move |error: *mut NSError| {
            if !error.is_null() {
                tracing::warn!("the system refused the notification");
                fallback();
            }
        });
        center.addNotificationRequest_withCompletionHandler(&request, Some(&done));
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(parent: Option<&str>) -> Target {
        Target {
            room_id: "Y2lzY29zcGFyazovL3VzL1JPT00vYWJj".into(),
            message_id: "Y2lzY29zcGFyazovL3VzL01FU1NBR0Uvc2Rm".into(),
            parent_id: parent.map(str::to_owned),
        }
    }

    #[test]
    fn target_round_trips() {
        for t in [target(None), target(Some("parent-1"))] {
            assert_eq!(decode_target(&encode_target(&t)), Some(t));
        }
    }

    #[test]
    fn foreign_identifier_is_not_a_target() {
        assert_eq!(decode_target("other|a|b|"), None);
        assert_eq!(decode_target("rustyex|only-room"), None);
        assert_eq!(decode_target("rustyex||m|"), None);
        assert_eq!(decode_target("rustyex|r|m||extra"), None);
        assert_eq!(decode_target(""), None);
    }

    #[test]
    fn reply_text_is_trimmed() {
        assert_eq!(clean_reply("  hello \n"), Some("hello".into()));
        assert_eq!(clean_reply("   \n"), None);
    }

    #[test]
    fn long_reply_is_cut_on_a_character_border() {
        let long = "ä".repeat(MAX_REPLY_BYTES);
        let cut = clean_reply(&long).unwrap();
        assert!(cut.len() <= MAX_REPLY_BYTES);
        assert!(cut.chars().all(|c| c == 'ä'));
    }

    #[test]
    fn reply_action_goes_to_the_right_space() {
        let id = encode_target(&target(Some("p1")));
        assert_eq!(
            classify(REPLY_ACTION, Some(" on it "), &id),
            Some(Response::Reply {
                target: target(Some("p1")),
                text: "on it".into()
            })
        );
    }

    #[test]
    fn empty_or_missing_reply_text_does_nothing() {
        let id = encode_target(&target(None));
        assert_eq!(classify(REPLY_ACTION, Some("  "), &id), None);
        assert_eq!(classify(REPLY_ACTION, None, &id), None);
    }

    #[test]
    fn click_opens_the_message() {
        let id = encode_target(&target(None));
        assert_eq!(
            classify("com.apple.UNNotificationDefaultActionIdentifier", None, &id),
            Some(Response::Open { target: target(None) })
        );
    }

    #[test]
    fn plugin_tap_and_reply_open_the_message() {
        let id = encode_target(&target(Some("p")));
        let open = Some(Response::Open { target: target(Some("p")) });
        assert_eq!(classify_plugin(TAP_ACTION, None, &id), open);
        assert_eq!(classify_plugin(REPLY_ACTION, None, &id), open);
        assert_eq!(classify_plugin(REPLY_ACTION, Some("  "), &id), open);
        assert_eq!(
            classify_plugin(REPLY_ACTION, Some(" ok "), &id),
            Some(Response::Reply { target: target(Some("p")), text: "ok".into() })
        );
        assert_eq!(classify_plugin("dismiss", None, &id), None);
        assert_eq!(classify_plugin(TAP_ACTION, None, "other|a|b|"), None);
    }

    #[test]
    fn dismiss_and_foreign_ids_do_nothing() {
        let id = encode_target(&target(None));
        assert_eq!(classify("com.apple.UNNotificationDismissActionIdentifier", None, &id), None);
        assert_eq!(classify(REPLY_ACTION, Some("x"), "someone-else"), None);
    }
}
