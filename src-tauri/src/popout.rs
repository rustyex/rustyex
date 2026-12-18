//! A space in its own window. The window loads the same page with `?popout=<space id>`.
//! It has its own page state. Both windows get the same core events, so they stay in sync.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

/// Window labels of popped out spaces start with this text. The capability file matches it.
pub(crate) const LABEL_PREFIX: &str = "space-";

/// A stable window label for a space. Webex ids hold characters that a label does not allow.
pub(crate) fn label(room_id: &str) -> String {
    use sha2::{Digest, Sha256};
    let hash: String = Sha256::digest(room_id.as_bytes())
        .iter()
        .take(8)
        .map(|b| format!("{b:02x}"))
        .collect();
    format!("{LABEL_PREFIX}{hash}")
}

fn percent_encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for b in text.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(b));
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// The page that the window loads.
pub(crate) fn page_url(room_id: &str) -> String {
    format!("index.html?popout={}", percent_encode(room_id))
}

/// The window title. It drops control characters and cuts long names.
pub(crate) fn window_title(title: &str) -> String {
    let clean: String = title.chars().filter(|c| !c.is_control()).take(80).collect();
    let clean = clean.trim();
    if clean.is_empty() {
        "rustyex".to_owned()
    } else {
        format!("{clean} - rustyex")
    }
}

/// Opens the window of a space, or brings the open one to the front.
pub(crate) fn open(app: &AppHandle, room_id: &str, title: &str) -> Result<(), String> {
    if room_id.trim().is_empty() {
        return Err("no space".into());
    }
    let label = label(room_id);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        return Ok(());
    }
    WebviewWindowBuilder::new(app, &label, WebviewUrl::App(page_url(room_id).into()))
        .title(window_title(title))
        .inner_size(520.0, 720.0)
        .min_inner_size(320.0, 360.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn label_is_stable_and_valid() {
        let a = label("Y2lzY29zcGFyazovL3VzL1JPT00v/with=odd+chars");
        assert_eq!(a, label("Y2lzY29zcGFyazovL3VzL1JPT00v/with=odd+chars"));
        assert_ne!(a, label("other"));
        assert!(a.starts_with(LABEL_PREFIX));
        assert!(a.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
        assert_eq!(a.len(), LABEL_PREFIX.len() + 16);
    }

    #[test]
    fn url_encodes_the_space_id() {
        assert_eq!(page_url("abc-1"), "index.html?popout=abc-1");
        assert_eq!(page_url("a/b=c&d"), "index.html?popout=a%2Fb%3Dc%26d");
    }

    #[test]
    fn title_is_clean() {
        assert_eq!(window_title("Design"), "Design - rustyex");
        assert_eq!(window_title("  \n "), "rustyex");
        assert_eq!(window_title(&"x".repeat(200)).len(), 80 + " - rustyex".len());
    }
}
