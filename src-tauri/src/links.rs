//! The rustyex:// link scheme.
//!
//! Rust only checks the shape of a link and keeps it in a queue. The UI reads the queue with
//! `take_deep_links` and parses the route. A link never sends a message. A compose link only
//! fills a draft.

use serde_json::json;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tauri_plugin_deep_link::DeepLinkExt;

const SCHEME_PREFIX: &str = "rustyex://";
const MAX_LEN: usize = 8192;
const MAX_QUEUE: usize = 20;
/// The same link twice within this time counts once. macOS reports a start link two ways.
const DEDUPE: Duration = Duration::from_secs(2);

/// Returns the trimmed link when it uses the rustyex scheme and has a sane size.
pub(crate) fn accept(raw: &str) -> Option<String> {
    let link = raw.trim();
    let head = link.get(..SCHEME_PREFIX.len())?;
    if !head.eq_ignore_ascii_case(SCHEME_PREFIX) || link.len() > MAX_LEN || link.len() == SCHEME_PREFIX.len() {
        return None;
    }
    if link.chars().any(|c| c.is_control()) {
        return None;
    }
    Some(link.to_owned())
}

#[derive(Default)]
pub(crate) struct LinkQueue {
    items: Vec<String>,
    last: Option<(String, Instant)>,
}

impl LinkQueue {
    const fn new() -> Self {
        Self { items: Vec::new(), last: None }
    }

    /// Adds a link. Returns false when it was a repeat or the queue is full.
    pub(crate) fn push(&mut self, link: String, now: Instant) -> bool {
        if let Some((prev, at)) = &self.last
            && *prev == link
            && now.duration_since(*at) < DEDUPE
        {
            return false;
        }
        self.last = Some((link.clone(), now));
        if self.items.len() >= MAX_QUEUE {
            return false;
        }
        self.items.push(link);
        true
    }

    pub(crate) fn take(&mut self) -> Vec<String> {
        std::mem::take(&mut self.items)
    }
}

static QUEUE: Mutex<LinkQueue> = Mutex::new(LinkQueue::new());

/// Hands the waiting links to the UI.
pub(crate) fn take_all() -> Vec<String> {
    QUEUE.lock().map(|mut q| q.take()).unwrap_or_default()
}

/// Queues one link from inside the app, for example from a Spotlight result.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn open(app: &AppHandle, link: String) {
    handle_urls(app, [link]);
}

/// Queues the links, shows the window and tells the UI to read the queue.
fn handle_urls(app: &AppHandle, urls: impl IntoIterator<Item = String>) {
    let now = Instant::now();
    let mut added = false;
    if let Ok(mut queue) = QUEUE.lock() {
        for raw in urls {
            if let Some(link) = accept(&raw) {
                added |= queue.push(link, now);
            }
        }
    }
    if added {
        crate::notify::show_window(app);
        if let Err(e) = app.emit("app-action", json!({ "action": "deep-link" })) {
            tracing::warn!("could not tell the UI about a link: {e}");
        }
    }
}

/// Listens for links. Call it once at startup.
pub(crate) fn init(app: &AppHandle) {
    let links = app.deep_link();
    // Linux without an installer, and Windows in a dev build, need the scheme registered at run time.
    #[cfg(any(target_os = "linux", all(target_os = "windows", debug_assertions)))]
    if let Err(e) = links.register_all() {
        tracing::warn!("could not register the rustyex link scheme: {e}");
    }
    let handle = app.clone();
    links.on_open_url(move |event| {
        handle_urls(&handle, event.urls().into_iter().map(|u| u.to_string()));
    });
    // The link that started the app.
    if let Ok(Some(urls)) = links.get_current() {
        handle_urls(app, urls.into_iter().map(|u| u.to_string()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_rustyex_scheme() {
        assert_eq!(accept(" rustyex://space/abc "), Some("rustyex://space/abc".into()));
        assert_eq!(accept("RUSTYEX://search?q=a"), Some("RUSTYEX://search?q=a".into()));
        assert_eq!(accept("https://example.com"), None);
        assert_eq!(accept("rustyex:/space"), None);
        assert_eq!(accept("rustyex://"), None);
        assert_eq!(accept(""), None);
        assert_eq!(accept("rüsty"), None);
    }

    #[test]
    fn rejects_control_characters_and_long_links() {
        assert_eq!(accept("rustyex://space/a\nb"), None);
        assert_eq!(accept(&format!("rustyex://space/{}", "a".repeat(MAX_LEN))), None);
    }

    #[test]
    fn queue_drops_quick_repeats_and_caps_its_size() {
        let mut q = LinkQueue::new();
        let t = Instant::now();
        assert!(q.push("rustyex://space/a".into(), t));
        assert!(!q.push("rustyex://space/a".into(), t + Duration::from_millis(500)));
        assert!(q.push("rustyex://space/a".into(), t + Duration::from_secs(3)));
        assert_eq!(q.take().len(), 2);
        assert!(q.take().is_empty());
        for i in 0..MAX_QUEUE {
            assert!(q.push(format!("rustyex://space/{i}"), t));
        }
        assert!(!q.push("rustyex://space/over".into(), t));
        assert_eq!(q.take().len(), MAX_QUEUE);
    }
}
