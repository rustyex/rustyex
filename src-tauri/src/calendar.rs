//! Meetings from the Mac calendar. A small bridge to EventKit and the detection of join links.
//! The link detection is plain Rust and runs on every platform. The EventKit part runs on macOS only.

// Only the EventKit part calls the link detection outside the tests.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use serde::Serialize;

/// The state of the calendar permission.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CalendarAccess {
    NotDetermined,
    Granted,
    Denied,
    Restricted,
    /// This system has no EventKit.
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Unsupported,
}

/// One calendar event that has a join link.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: String,
    pub title: String,
    /// RFC 3339 in UTC.
    pub start: String,
    pub end: String,
    pub calendar: String,
    /// "webex", "zoom", "teams" or "meet".
    pub provider: String,
    pub join_url: String,
    pub location: Option<String>,
}

/// A join link that was found in the text of an event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JoinLink {
    pub provider: &'static str,
    pub url: String,
}

fn hex(c: u8) -> Option<u8> {
    (c as char).to_digit(16).map(|d| d as u8)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%'
            && i + 2 < b.len()
            && let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2]))
        {
            out.push(h * 16 + l);
            i += 3;
            continue;
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Splits a url into the lower case host and the path with the query.
fn split_url(url: &str) -> Option<(String, &str)> {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))?;
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = rest[..end].split('@').next_back()?.split(':').next()?;
    if host.is_empty() {
        return None;
    }
    Some((host.to_ascii_lowercase(), &rest[end..]))
}

fn host_is(host: &str, domain: &str) -> bool {
    host == domain || host.ends_with(&format!(".{domain}"))
}

/// The provider of one url, or None when it is no meeting link.
fn provider_of(url: &str) -> Option<&'static str> {
    let (host, path) = split_url(url)?;
    let path_lower = path.to_ascii_lowercase();
    let starts = |p: &[&str]| p.iter().any(|x| path_lower.starts_with(x));
    if host_is(&host, "webex.com") {
        // A bare home page is no meeting.
        return (path.len() > 1).then_some("webex");
    }
    if host_is(&host, "zoom.us") || host_is(&host, "zoom.com") || host_is(&host, "zoomgov.com") {
        return starts(&["/j/", "/my/", "/s/", "/w/", "/wc/"]).then_some("zoom");
    }
    if host == "teams.microsoft.com" {
        return starts(&["/l/meetup-join/", "/meet/"]).then_some("teams");
    }
    if host == "teams.live.com" {
        return starts(&["/meet/"]).then_some("teams");
    }
    if host == "meet.google.com" {
        let code = path_lower.trim_start_matches('/');
        let code = code.split(['?', '#']).next().unwrap_or("");
        return (code.len() >= 3 && !matches!(code, "landing" | "new")).then_some("meet");
    }
    None
}

/// Finds the urls in a text. A url ends at a space or a closing mark.
fn urls_in(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(i) = rest.find("http") {
        let tail = &rest[i..];
        if !(tail.starts_with("https://") || tail.starts_with("http://")) {
            rest = &rest[i + 4..];
            continue;
        }
        let end = tail
            .find(|c: char| c.is_whitespace() || matches!(c, '<' | '>' | '"' | '\'' | ')' | ']' | '}'))
            .unwrap_or(tail.len());
        let url = tail[..end].trim_end_matches(['.', ',', ';', ':', '!']);
        out.push(url.to_string());
        rest = &tail[end..];
    }
    out
}

/// Undoes the Outlook safe link wrapper. Returns the url itself for other links.
fn unwrap_safelink(url: &str) -> String {
    let Some((host, path)) = split_url(url) else {
        return url.to_string();
    };
    if !host.ends_with("safelinks.protection.outlook.com") {
        return url.to_string();
    }
    let query = path.split_once('?').map_or("", |x| x.1);
    for pair in query.split('&') {
        if let Some(v) = pair.strip_prefix("url=") {
            return percent_decode(v);
        }
    }
    url.to_string()
}

/// Looks for a meeting link in the given texts. The first text with a link wins.
/// Pass the url field, then the location, then the notes.
pub fn detect_join_link(texts: &[&str]) -> Option<JoinLink> {
    for text in texts {
        for raw in urls_in(text) {
            let url = unwrap_safelink(&raw);
            if let Some(provider) = provider_of(&url) {
                return Some(JoinLink { provider, url });
            }
        }
    }
    None
}

#[cfg(target_os = "macos")]
mod mac {
    use super::{CalendarAccess, CalendarEvent, detect_join_link};
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::{Bool, NSObjectProtocol};
    use objc2::sel;
    use objc2_event_kit::{EKAuthorizationStatus, EKEntityType, EKEventStatus, EKEventStore};
    use objc2_foundation::{NSDate, NSError};
    use std::sync::mpsc;
    use std::time::Duration;

    pub fn access() -> CalendarAccess {
        // SAFETY: A class method without arguments other than the entity type.
        let status = unsafe { EKEventStore::authorizationStatusForEntityType(EKEntityType::Event) };
        match status {
            EKAuthorizationStatus::NotDetermined => CalendarAccess::NotDetermined,
            EKAuthorizationStatus::Restricted => CalendarAccess::Restricted,
            EKAuthorizationStatus::Denied => CalendarAccess::Denied,
            // Write only access cannot read events.
            EKAuthorizationStatus::WriteOnly => CalendarAccess::Denied,
            EKAuthorizationStatus::FullAccess => CalendarAccess::Granted,
            _ => CalendarAccess::Denied,
        }
    }

    /// Asks the system for access. The system shows its prompt once. Blocks until the user answers.
    #[allow(deprecated)]
    pub fn request_access() -> CalendarAccess {
        if access() != CalendarAccess::NotDetermined {
            return access();
        }
        // SAFETY: EventKit calls on a fresh store. The block lives until the answer arrives.
        unsafe {
            let store = EKEventStore::new();
            let (tx, rx) = mpsc::channel::<bool>();
            let block = RcBlock::new(move |granted: Bool, _error: *mut NSError| {
                let _ = tx.send(granted.as_bool());
            });
            let ptr = (&*block as *const block2::Block<dyn Fn(Bool, *mut NSError)>)
                as *mut block2::DynBlock<dyn Fn(Bool, *mut NSError)>;
            if store.respondsToSelector(sel!(requestFullAccessToEventsWithCompletion:)) {
                store.requestFullAccessToEventsWithCompletion(ptr);
            } else {
                // macOS 13 and older.
                store.requestAccessToEntityType_completion(EKEntityType::Event, ptr);
            }
            let _ = rx.recv_timeout(Duration::from_secs(300));
        }
        access()
    }

    fn string(s: Option<Retained<objc2_foundation::NSString>>) -> String {
        s.map(|s| s.to_string()).unwrap_or_default()
    }

    /// Events with a join link between two unix times in seconds, sorted by start.
    pub fn events(from: f64, to: f64) -> Vec<CalendarEvent> {
        scan(from, to, true)
    }

    /// All timed events between two unix times in seconds, sorted by start. Events without a
    /// join link have an empty provider and join_url. The MCP server uses this to find free time.
    pub fn all_events(from: f64, to: f64) -> Vec<CalendarEvent> {
        scan(from, to, false)
    }

    fn scan(from: f64, to: f64, links_only: bool) -> Vec<CalendarEvent> {
        if access() != CalendarAccess::Granted {
            return Vec::new();
        }
        // SAFETY: EventKit calls on a store that this function owns.
        unsafe {
            let store = EKEventStore::new();
            let start = NSDate::dateWithTimeIntervalSince1970(from);
            let end = NSDate::dateWithTimeIntervalSince1970(to);
            let predicate = store.predicateForEventsWithStartDate_endDate_calendars(&start, &end, None);
            let found = store.eventsMatchingPredicate(&predicate);
            let mut out = Vec::new();
            for ev in found.iter() {
                if ev.isAllDay() || ev.status() == EKEventStatus::Canceled {
                    continue;
                }
                let url = ev.URL().and_then(|u| u.absoluteString()).map(|s| s.to_string()).unwrap_or_default();
                let location = string(ev.location());
                let notes = string(ev.notes());
                let link = detect_join_link(&[&url, &location, &notes]);
                if links_only && link.is_none() {
                    continue;
                }
                let s = ev.startDate().timeIntervalSince1970();
                let e = ev.endDate().timeIntervalSince1970();
                let (Some(sd), Some(ed)) = (
                    chrono::DateTime::from_timestamp(s as i64, 0),
                    chrono::DateTime::from_timestamp(e as i64, 0),
                ) else {
                    continue;
                };
                let base = ev
                    .eventIdentifier()
                    .map(|i| i.to_string())
                    .unwrap_or_else(|| ev.calendarItemIdentifier().to_string());
                out.push(CalendarEvent {
                    id: format!("{base}@{}", s as i64),
                    title: ev.title().to_string(),
                    start: sd.to_rfc3339(),
                    end: ed.to_rfc3339(),
                    calendar: ev.calendar().map(|c| c.title().to_string()).unwrap_or_default(),
                    provider: link.as_ref().map(|l| l.provider.to_string()).unwrap_or_default(),
                    join_url: link.map(|l| l.url).unwrap_or_default(),
                    location: (!location.is_empty() && !location.starts_with("http")).then_some(location),
                });
            }
            out.sort_by(|a, b| a.start.cmp(&b.start));
            out
        }
    }
}

#[cfg(target_os = "macos")]
pub use mac::{access, all_events, events, request_access};

#[cfg(not(target_os = "macos"))]
pub fn access() -> CalendarAccess {
    CalendarAccess::Unsupported
}
#[cfg(not(target_os = "macos"))]
pub fn request_access() -> CalendarAccess {
    CalendarAccess::Unsupported
}
#[cfg(not(target_os = "macos"))]
pub fn events(_from: f64, _to: f64) -> Vec<CalendarEvent> {
    Vec::new()
}
#[cfg(not(target_os = "macos"))]
pub fn all_events(_from: f64, _to: f64) -> Vec<CalendarEvent> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn detect(text: &str) -> Option<(&'static str, String)> {
        detect_join_link(&[text]).map(|l| (l.provider, l.url))
    }

    #[test]
    fn finds_the_four_providers() {
        assert_eq!(
            detect("Join: https://acme.webex.com/meet/jane.doe now").unwrap().0,
            "webex"
        );
        assert_eq!(detect("https://us02web.zoom.us/j/123456789?pwd=abc").unwrap().0, "zoom");
        assert_eq!(
            detect("<https://teams.microsoft.com/l/meetup-join/19%3ameeting_x/0?context=1>")
                .unwrap()
                .0,
            "teams"
        );
        assert_eq!(detect("https://meet.google.com/abc-defg-hij").unwrap().0, "meet");
    }

    #[test]
    fn trims_closing_marks() {
        assert_eq!(
            detect("(see https://acme.webex.com/meet/jane.)").unwrap().1,
            "https://acme.webex.com/meet/jane"
        );
        assert_eq!(
            detect("Link: \"https://zoom.us/j/1\", pass 5").unwrap().1,
            "https://zoom.us/j/1"
        );
    }

    #[test]
    fn ignores_other_links_and_home_pages() {
        assert!(detect("https://example.com/j/123").is_none());
        assert!(detect("https://www.webex.com/").is_none());
        assert!(detect("https://zoom.us/pricing").is_none());
        assert!(detect("https://meet.google.com/landing").is_none());
        assert!(detect("https://teams.microsoft.com/").is_none());
        assert!(detect("https://evilzoom.us/j/123").is_none());
        assert!(detect("no link http").is_none());
        assert!(detect("").is_none());
    }

    #[test]
    fn unwraps_outlook_safe_links() {
        let t = "https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fteams.microsoft.com%2Fl%2Fmeetup-join%2Fabc&data=05";
        let (p, u) = detect(t).unwrap();
        assert_eq!(p, "teams");
        assert_eq!(u, "https://teams.microsoft.com/l/meetup-join/abc");
    }

    #[test]
    fn first_text_with_a_link_wins() {
        let l = detect_join_link(&["", "https://zoom.us/j/1", "https://acme.webex.com/meet/x"]).unwrap();
        assert_eq!(l.provider, "zoom");
        let l = detect_join_link(&["no link", "see https://other.example.com then https://meet.google.com/abc-defg-hij"]).unwrap();
        assert_eq!(l.provider, "meet");
    }

    #[test]
    fn host_checks_use_the_domain_end() {
        assert!(provider_of("https://webex.com.evil.test/meet/x").is_none());
        assert_eq!(provider_of("https://WEBEX.com/meet/x"), Some("webex"));
        assert_eq!(provider_of("https://user@zoom.us:443/j/9"), Some("zoom"));
    }
}
