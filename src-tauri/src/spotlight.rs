//! Spotlight search for spaces and people.
//!
//! The UI sends the names of spaces and people. Rust puts them in the Core Spotlight index of
//! this app. The index stays on this Mac. It holds no message text. A click on a result gives the
//! app an NSUserActivity. Rust turns it into a rustyex:// link and queues it like any other link.
//!
//! Tao implements application:continueUserActivity:restorationHandler: for web links only.
//! Tauri has no hook for other activities. On macOS, install() swaps the method of the app
//! delegate class at run time. The new method handles Spotlight activities and passes all other
//! activities to the old method.

#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use serde::Deserialize;

/// Items of this app share one domain. One call can remove all of them.
pub(crate) const DOMAIN: &str = "dev.rustyex.app.spotlight";
const MAX_ENTRIES: usize = 5000;
const MAX_ID: usize = 512;
const MAX_TITLE: usize = 200;
const MAX_SUBTITLE: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Kind {
    Space,
    Person,
}

/// A space or a person for the index.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(crate) struct Entry {
    pub kind: Kind,
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
}

/// A reference to one indexed item.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(crate) struct ItemRef {
    pub kind: Kind,
    pub id: String,
}

/// The unique identifier of an item in the index.
pub(crate) fn identifier(kind: Kind, id: &str) -> String {
    let prefix = match kind {
        Kind::Space => "space",
        Kind::Person => "person",
    };
    format!("{prefix}:{id}")
}

/// Reads an identifier that identifier() made.
pub(crate) fn parse_identifier(text: &str) -> Option<ItemRef> {
    let (kind, id) = text.split_once(':')?;
    let kind = match kind {
        "space" => Kind::Space,
        "person" => Kind::Person,
        _ => return None,
    };
    (!id.is_empty() && id.len() <= MAX_ID).then(|| ItemRef { kind, id: id.to_owned() })
}

/// Encodes a value for a link. Letters, digits and - . _ ~ stay as they are.
fn encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for b in text.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// The rustyex:// link that opens an item. src/lib/deepLink.ts reads it.
pub(crate) fn link_for(item: &ItemRef) -> String {
    match item.kind {
        Kind::Space => format!("rustyex://space/{}", encode(&item.id)),
        Kind::Person => format!("rustyex://person?id={}", encode(&item.id)),
    }
}

/// The link for the identifier of a Spotlight result.
pub(crate) fn link_for_identifier(text: &str) -> Option<String> {
    parse_identifier(text).map(|item| link_for(&item))
}

fn clip(text: &str, max: usize) -> String {
    text.trim().chars().filter(|c| !c.is_control()).take(max).collect()
}

/// Drops entries without id or title, cuts long text, removes repeats and caps the count.
pub(crate) fn sanitize(entries: Vec<Entry>) -> Vec<Entry> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for e in entries {
        let id = e.id.trim().to_owned();
        let title = clip(&e.title, MAX_TITLE);
        if id.is_empty() || id.len() > MAX_ID || title.is_empty() || !seen.insert((e.kind, id.clone())) {
            continue;
        }
        out.push(Entry { kind: e.kind, id, title, subtitle: clip(&e.subtitle, MAX_SUBTITLE) });
        if out.len() >= MAX_ENTRIES {
            break;
        }
    }
    out
}

/// Adds or replaces items in the index.
pub(crate) fn index(entries: Vec<Entry>) -> Result<usize, String> {
    let entries = sanitize(entries);
    let n = entries.len();
    #[cfg(target_os = "macos")]
    mac::index(&entries)?;
    Ok(n)
}

/// Removes items from the index.
pub(crate) fn remove(items: &[ItemRef]) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    mac::remove(items);
    #[cfg(not(target_os = "macos"))]
    let _ = items;
    Ok(())
}

/// Removes every item of this app. Logout calls it.
pub(crate) fn clear() {
    #[cfg(target_os = "macos")]
    mac::clear();
}

/// Makes a click on a result open the app. Call it once at startup on the main thread.
pub(crate) fn install(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    mac::install(app);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{DOMAIN, Entry, ItemRef, identifier, link_for_identifier};
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
    use objc2::{AnyThread, class, msg_send, sel};
    use objc2_core_spotlight::{
        CSSearchableIndex, CSSearchableItem, CSSearchableItemActionType, CSSearchableItemActivityIdentifier,
        CSSearchableItemAttributeSet,
    };
    use objc2_foundation::{NSArray, NSString};
    use std::sync::OnceLock;
    use tauri::AppHandle;

    static APP: OnceLock<AppHandle> = OnceLock::new();
    static ORIGINAL: OnceLock<Imp> = OnceLock::new();

    fn available() -> bool {
        // SAFETY: A class method without arguments.
        unsafe { CSSearchableIndex::isIndexingAvailable() }
    }

    fn strings(items: impl IntoIterator<Item = String>) -> Retained<NSArray<NSString>> {
        let list: Vec<Retained<NSString>> = items.into_iter().map(|s| NSString::from_str(&s)).collect();
        NSArray::from_retained_slice(&list)
    }

    pub(super) fn index(entries: &[Entry]) -> Result<(), String> {
        if entries.is_empty() || !available() {
            return Ok(());
        }
        let domain = NSString::from_str(DOMAIN);
        let content_type = NSString::from_str("public.content");
        let mut items: Vec<Retained<CSSearchableItem>> = Vec::with_capacity(entries.len());
        for e in entries {
            // SAFETY: Plain init and setter calls on objects that this function owns.
            #[allow(deprecated)]
            let set = unsafe {
                CSSearchableItemAttributeSet::initWithItemContentType(CSSearchableItemAttributeSet::alloc(), &content_type)
            };
            let title = NSString::from_str(&e.title);
            let keywords = strings([e.title.clone()]);
            // SAFETY: The setters copy their arguments.
            unsafe {
                set.setTitle(Some(&title));
                set.setDisplayName(Some(&title));
                set.setKeywords(Some(&keywords));
                if !e.subtitle.is_empty() {
                    set.setContentDescription(Some(&NSString::from_str(&e.subtitle)));
                }
            }
            let id = NSString::from_str(&identifier(e.kind, &e.id));
            // SAFETY: All arguments are valid objects.
            let item = unsafe {
                CSSearchableItem::initWithUniqueIdentifier_domainIdentifier_attributeSet(
                    CSSearchableItem::alloc(),
                    Some(&id),
                    Some(&domain),
                    &set,
                )
            };
            items.push(item);
        }
        let array = NSArray::from_retained_slice(&items);
        let done = block2::RcBlock::new(|error: *mut objc2_foundation::NSError| {
            if !error.is_null() {
                tracing::warn!("Spotlight could not index the items");
            }
        });
        // SAFETY: The index copies the block when it needs it after the call.
        unsafe { CSSearchableIndex::defaultSearchableIndex().indexSearchableItems_completionHandler(&array, Some(&done)) };
        Ok(())
    }

    pub(super) fn remove(items: &[ItemRef]) {
        if items.is_empty() || !available() {
            return;
        }
        let ids = strings(items.iter().map(|i| identifier(i.kind, &i.id)));
        // SAFETY: A valid array and no handler.
        unsafe { CSSearchableIndex::defaultSearchableIndex().deleteSearchableItemsWithIdentifiers_completionHandler(&ids, None) };
    }

    pub(super) fn clear() {
        if !available() {
            return;
        }
        let domains = strings([DOMAIN.to_owned()]);
        // SAFETY: A valid array and no handler.
        unsafe { CSSearchableIndex::defaultSearchableIndex().deleteSearchableItemsWithDomainIdentifiers_completionHandler(&domains, None) };
    }

    /// The identifier of the item that the user clicked, when the activity comes from Spotlight.
    ///
    /// # Safety
    /// `activity` must be null or point to an NSUserActivity.
    unsafe fn spotlight_identifier(activity: *mut AnyObject) -> Option<String> {
        let activity = unsafe { activity.as_ref()? };
        let kind: Option<Retained<NSString>> = unsafe { msg_send![activity, activityType] };
        // SAFETY: The statics are constants of the framework.
        if kind?.to_string() != unsafe { CSSearchableItemActionType }.to_string() {
            return None;
        }
        let info: Option<Retained<AnyObject>> = unsafe { msg_send![activity, userInfo] };
        let key: &NSString = unsafe { CSSearchableItemActivityIdentifier };
        let value: Option<Retained<NSString>> = unsafe { msg_send![&*info?, objectForKey: key] };
        value.map(|v| v.to_string())
    }

    /// Replaces application:continueUserActivity:restorationHandler: of the app delegate.
    unsafe extern "C-unwind" fn continue_activity(
        this: *mut AnyObject,
        cmd: Sel,
        app: *mut AnyObject,
        activity: *mut AnyObject,
        handler: *mut AnyObject,
    ) -> Bool {
        // A panic must not unwind into AppKit. A failed read counts as "not a Spotlight activity".
        // SAFETY: AppKit passes an NSUserActivity.
        let link = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            unsafe { spotlight_identifier(activity) }.and_then(|id| link_for_identifier(&id))
        }));
        if let Ok(Some(link)) = link {
            if let Some(app) = APP.get() {
                crate::links::open(app, link);
            }
            return Bool::YES;
        }
        match ORIGINAL.get() {
            Some(original) => {
                // SAFETY: The original has the same signature as this function.
                let original: unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut AnyObject) -> Bool =
                    unsafe { std::mem::transmute(*original) };
                unsafe { original(this, cmd, app, activity, handler) }
            }
            None => Bool::NO,
        }
    }

    pub(super) fn install(app: &AppHandle) {
        let _ = APP.set(app.clone());
        if ORIGINAL.get().is_some() {
            return;
        }
        // SAFETY: Setup runs on the main thread, where the delegate is set.
        let delegate: Option<Retained<AnyObject>> = unsafe {
            let shared: Option<Retained<AnyObject>> = msg_send![class!(NSApplication), sharedApplication];
            match shared {
                Some(shared) => msg_send![&*shared, delegate],
                None => None,
            }
        };
        let Some(delegate) = delegate else {
            tracing::warn!("Spotlight results cannot open the app, there is no app delegate");
            return;
        };
        let class: &AnyClass = delegate.class();
        let Some(method) = class.instance_method(sel!(application:continueUserActivity:restorationHandler:)) else {
            tracing::warn!("Spotlight results cannot open the app, the delegate has no continue activity method");
            return;
        };
        // SAFETY: The new function has the signature of the method.
        let new: Imp = unsafe { std::mem::transmute(continue_activity as unsafe extern "C-unwind" fn(_, _, _, _, _) -> Bool) };
        // The old method is stored first, so a call right after the swap finds it.
        let _ = ORIGINAL.set(method.implementation());
        unsafe { method.set_implementation(new) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(kind: Kind, id: &str, title: &str) -> Entry {
        Entry { kind, id: id.into(), title: title.into(), subtitle: String::new() }
    }

    #[test]
    fn identifier_round_trips() {
        let id = identifier(Kind::Space, "Y2lz:b/c=");
        assert_eq!(id, "space:Y2lz:b/c=");
        assert_eq!(parse_identifier(&id), Some(ItemRef { kind: Kind::Space, id: "Y2lz:b/c=".into() }));
        assert_eq!(parse_identifier("person:abc"), Some(ItemRef { kind: Kind::Person, id: "abc".into() }));
    }

    #[test]
    fn rejects_foreign_identifiers() {
        assert_eq!(parse_identifier("file:abc"), None);
        assert_eq!(parse_identifier("space:"), None);
        assert_eq!(parse_identifier("abc"), None);
        assert_eq!(parse_identifier(&format!("space:{}", "a".repeat(MAX_ID + 1))), None);
    }

    #[test]
    fn links_encode_the_id() {
        assert_eq!(link_for_identifier("space:Y2lz/a=="), Some("rustyex://space/Y2lz%2Fa%3D%3D".into()));
        assert_eq!(link_for_identifier("person:abc-1_2"), Some("rustyex://person?id=abc-1_2".into()));
        assert_eq!(link_for_identifier("other:abc"), None);
    }

    #[test]
    fn links_pass_the_link_check() {
        let link = link_for_identifier("space:a b\u{e4}").unwrap();
        assert_eq!(crate::links::accept(&link), Some(link));
    }

    #[test]
    fn sanitize_drops_bad_entries_and_repeats() {
        let list = vec![
            entry(Kind::Space, "a", "  Design  "),
            entry(Kind::Space, "a", "Again"),
            entry(Kind::Person, "a", "Same id, other kind"),
            entry(Kind::Space, "", "No id"),
            entry(Kind::Space, "b", "   "),
            entry(Kind::Space, "c", "Line\nbreak"),
        ];
        let out = sanitize(list);
        let titles: Vec<_> = out.iter().map(|e| e.title.as_str()).collect();
        assert_eq!(titles, ["Design", "Same id, other kind", "Linebreak"]);
    }

    #[test]
    fn sanitize_cuts_long_text_and_caps_the_count() {
        let mut long = entry(Kind::Space, "a", &"x".repeat(MAX_TITLE + 50));
        long.subtitle = "y".repeat(MAX_SUBTITLE + 50);
        let out = sanitize(vec![long]);
        assert_eq!(out[0].title.chars().count(), MAX_TITLE);
        assert_eq!(out[0].subtitle.chars().count(), MAX_SUBTITLE);
        let many = (0..MAX_ENTRIES + 10).map(|i| entry(Kind::Space, &i.to_string(), "t")).collect();
        assert_eq!(sanitize(many).len(), MAX_ENTRIES);
    }
}
