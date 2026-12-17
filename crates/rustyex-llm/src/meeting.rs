//! Finds a meeting that people want to schedule in a short chat. The model runs on this computer.
//!
//! The model answers in plain lines. The code checks every value, so a wrong date or time never
//! reaches the form. The user always confirms the meeting.

use crate::{Engine, Error, Result};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};

const ANSWER_TOKENS: usize = 200;
/// At most this many chat lines go into the prompt. The newest stay.
pub const MAX_LINES: usize = 8;
/// At most this many characters of one chat line go into the prompt.
const LINE_CHARS: usize = 500;
const MAX_PEOPLE: usize = 8;

/// One line of the chat.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChatLine {
    pub author: String,
    pub text: String,
}

/// A local date and time without a time zone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LocalNow {
    pub year: i32,
    pub month: u32,
    pub day: u32,
    pub hour: u32,
    pub minute: u32,
}

impl LocalNow {
    /// Reads "YYYY-MM-DD HH:MM".
    pub fn parse(s: &str) -> Option<Self> {
        let (d, t) = s.trim().split_once(' ')?;
        let (year, month, day) = parse_date(d)?;
        let (hour, minute) = parse_time(t)?;
        Some(Self {
            year,
            month,
            day,
            hour,
            minute,
        })
    }
}

/// What the model found. Every field except the title can be missing.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MeetingHint {
    pub title: String,
    /// Local date as YYYY-MM-DD.
    pub date: Option<String>,
    /// Local time as HH:MM.
    pub time: Option<String>,
    pub minutes: Option<u32>,
    /// Names of the people that the chat names for the meeting.
    pub people: Vec<String>,
}

const WEEKDAYS: [&str; 7] = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
];

fn is_leap(y: i32) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

fn days_in_month(y: i32, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ if is_leap(y) => 29,
        _ => 28,
    }
}

/// Days since 1970-01-01.
fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - i64::from(m <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (i64::from(m) + 9) % 12;
    let doy = (153 * mp + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = (yoe + era * 400) as i32 + i32::from(m <= 2);
    (y, m, d)
}

/// Index of the weekday, Monday is 0.
fn weekday_index(days: i64) -> usize {
    // 1970-01-01 was a Thursday.
    (days + 3).rem_euclid(7) as usize
}

fn parse_date(s: &str) -> Option<(i32, u32, u32)> {
    let mut it = s.trim().split('-');
    let (y, m, d) = (it.next()?, it.next()?, it.next()?);
    if it.next().is_some() || y.len() != 4 || m.len() != 2 || d.len() != 2 {
        return None;
    }
    let (y, m, d): (i32, u32, u32) = (y.parse().ok()?, m.parse().ok()?, d.parse().ok()?);
    ((1..=12).contains(&m) && d >= 1 && d <= days_in_month(y, m)).then_some((y, m, d))
}

fn parse_time(s: &str) -> Option<(u32, u32)> {
    let (h, m) = s.trim().split_once(':')?;
    if h.is_empty() || h.len() > 2 || m.len() != 2 {
        return None;
    }
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    (h < 24 && m < 60).then_some((h, m))
}

/// Turns the day word of the model into a date. The code does the date math, not the model.
/// "today", "tomorrow" and "day after tomorrow" count from today. A weekday name is the first such day
/// after today. A date like 2026-12-24 must not lie before today.
pub fn resolve_day(day: &str, now: LocalNow) -> Option<(i32, u32, u32)> {
    let d = day.trim().trim_end_matches('.').to_ascii_lowercase();
    let today = days_from_civil(now.year, now.month, now.day);
    let offset = match d.as_str() {
        "today" => Some(0),
        "tomorrow" => Some(1),
        "day after tomorrow" => Some(2),
        _ => WEEKDAYS
            .iter()
            .position(|w| w.eq_ignore_ascii_case(&d))
            .map(|w| {
                let diff = (w as i64 - weekday_index(today) as i64).rem_euclid(7);
                if diff == 0 { 7 } else { diff }
            }),
    };
    if let Some(o) = offset {
        return Some(civil_from_days(today + o));
    }
    parse_date(&d).filter(|(y, m, dd)| days_from_civil(*y, *m, *dd) >= today)
}

fn system_prompt(now: LocalNow) -> String {
    format!(
        "You read a short chat and find a meeting, call or appointment that the people want to hold. \
Answer in exactly these six lines and write nothing else.\n\
MEETING: yes or no\n\
TITLE: a short title of at most six words\n\
DAY: today, tomorrow, day after tomorrow, a weekday name in English such as Monday, or a date as YYYY-MM-DD\n\
TIME: HH:MM in 24 hour format\n\
MINUTES: the length in minutes\n\
PEOPLE: the names of the people who take part, separated by commas\n\
Answer MEETING: yes when somebody proposes, asks for or agrees to a meeting, call or appointment. \
Answer MEETING: no for all other chats. \
Write none for each value that the chat does not give. \
When the chat names a weekday in any language, write that weekday in English. \
Write tomorrow or day after tomorrow only when the chat says so. \
Today is {:04}-{:02}-{:02}, a {}. The current time is {:02}:{:02}. \
A time from 1 to 7 without am or pm means the afternoon, so 3 is 15:00. A time from 8 to 11 without am or pm means the morning.",
        now.year,
        now.month,
        now.day,
        WEEKDAYS[weekday_index(days_from_civil(now.year, now.month, now.day))],
        now.hour,
        now.minute,
    )
}

fn user_turn(lines: &[ChatLine]) -> String {
    let mut chat = String::new();
    let skip = lines.len().saturating_sub(MAX_LINES);
    for l in &lines[skip..] {
        let text: String = l.text.split_whitespace().collect::<Vec<_>>().join(" ");
        let text: String = text.chars().take(LINE_CHARS).collect();
        if text.is_empty() {
            continue;
        }
        chat.push_str(&format!("{}: {}\n", l.author.trim(), text));
    }
    format!(
        "Find the meeting in this chat.\n\nChat:\n\"\"\"\n{}\"\"\"",
        chat
    )
}

fn capitalize(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

fn value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let rest = line.trim().trim_start_matches(['-', '*', ' ']);
    let (k, v) = rest.split_once(':')?;
    k.trim()
        .trim_matches('*')
        .eq_ignore_ascii_case(key)
        .then(|| v.trim().trim_matches('*').trim())
}

fn is_none(v: &str) -> bool {
    let t = v.trim().trim_end_matches('.');
    t.is_empty()
        || ["none", "n/a", "unknown", "-"]
            .iter()
            .any(|n| t.eq_ignore_ascii_case(n))
}

/// Reads the answer of the model. Returns None when there is no meeting or no title.
/// The day word becomes a date. A bad day, a date before today or a bad time becomes None.
pub fn parse_answer(answer: &str, now: LocalNow) -> Option<MeetingHint> {
    let (mut meeting, mut title, mut date, mut time, mut minutes, mut people) =
        (None, None, None, None, None, Vec::new());
    for line in crate::summarize::clean(answer).lines() {
        if let Some(v) = value(line, "meeting") {
            meeting = Some(v.to_ascii_lowercase().starts_with("yes"));
        } else if let Some(v) = value(line, "title") {
            title = Some(v.to_string());
        } else if let Some(v) = value(line, "day") {
            date = Some(v.to_string());
        } else if let Some(v) = value(line, "time") {
            time = Some(v.to_string());
        } else if let Some(v) = value(line, "minutes") {
            minutes = Some(v.to_string());
        } else if let Some(v) = value(line, "people") {
            people = v
                .split([',', ';'])
                .map(|p| p.trim().trim_matches('"').trim().to_string())
                .filter(|p| !is_none(p) && p.chars().count() <= 60)
                .take(MAX_PEOPLE)
                .collect();
        }
    }
    if meeting != Some(true) {
        return None;
    }
    let title: String = title.filter(|t| !is_none(t))?.chars().take(128).collect();
    let title = capitalize(&title);
    let date = date
        .filter(|d| !is_none(d))
        .and_then(|d| resolve_day(&d, now))
        .map(|(y, m, d)| format!("{y:04}-{m:02}-{d:02}"));
    let time = time
        .filter(|t| !is_none(t))
        .and_then(|t| parse_time(&t))
        .map(|(h, m)| format!("{h:02}:{m:02}"));
    let minutes = minutes
        .filter(|m| !is_none(m))
        .and_then(|m| {
            m.split_whitespace()
                .next()
                .and_then(|n| n.parse::<u32>().ok())
        })
        .filter(|m| (5..=480).contains(m));
    Some(MeetingHint {
        title,
        date,
        time,
        minutes,
        people,
    })
}

/// Looks for a meeting in the newest lines of a chat. Returns None when the chat holds none.
pub fn extract_meeting(
    engine: &mut dyn Engine,
    lines: &[ChatLine],
    now: LocalNow,
    cancel: &AtomicBool,
) -> Result<Option<MeetingHint>> {
    if lines.iter().all(|l| l.text.trim().is_empty()) {
        return Err(Error::Empty);
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    let mut raw = String::new();
    engine.generate(
        &system_prompt(now),
        &user_turn(lines),
        ANSWER_TOKENS,
        &mut |piece| {
            raw.push_str(piece);
            !cancel.load(Ordering::Relaxed)
        },
    )?;
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    Ok(parse_answer(&raw, now))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::MockEngine;

    const NOW: LocalNow = LocalNow {
        year: 2026,
        month: 12,
        day: 17,
        hour: 14,
        minute: 30,
    };

    fn line(a: &str, t: &str) -> ChatLine {
        ChatLine {
            author: a.into(),
            text: t.into(),
        }
    }

    #[test]
    fn dates_and_weekdays_are_right() {
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(
            civil_from_days(days_from_civil(2026, 12, 31) + 1),
            (2027, 1, 1)
        );
        assert_eq!(
            civil_from_days(days_from_civil(2028, 2, 28) + 1),
            (2028, 2, 29)
        );
        // 2026-12-17 is a Thursday.
        assert_eq!(
            WEEKDAYS[weekday_index(days_from_civil(2026, 12, 17))],
            "Thursday"
        );
    }

    #[test]
    fn day_words_become_dates() {
        // 2026-12-17 is a Thursday.
        assert_eq!(resolve_day("tomorrow", NOW), Some((2026, 12, 18)));
        assert_eq!(resolve_day("Today.", NOW), Some((2026, 12, 17)));
        assert_eq!(resolve_day("day after tomorrow", NOW), Some((2026, 12, 19)));
        assert_eq!(resolve_day("Monday", NOW), Some((2026, 12, 21)));
        assert_eq!(resolve_day("friday", NOW), Some((2026, 12, 18)));
        assert_eq!(resolve_day("Thursday", NOW), Some((2026, 12, 24)));
        assert_eq!(
            resolve_day("Thursday", LocalNow { day: 31, ..NOW }),
            Some((2027, 1, 7))
        );
        assert_eq!(resolve_day("2026-12-24", NOW), Some((2026, 12, 24)));
        assert_eq!(resolve_day("2026-12-10", NOW), None);
        assert_eq!(resolve_day("soon", NOW), None);
    }

    #[test]
    fn now_is_read_from_text() {
        assert_eq!(LocalNow::parse("2026-12-17 14:30"), Some(NOW));
        assert_eq!(LocalNow::parse("2026-13-17 14:30"), None);
        assert_eq!(LocalNow::parse("2026-12-17"), None);
    }

    #[test]
    fn a_full_answer_becomes_a_hint() {
        let a = "MEETING: yes\nTITLE: Release sync\nDAY: tomorrow\nTIME: 15:00\nMINUTES: 30\nPEOPLE: Ana, Ben";
        let h = parse_answer(a, NOW).unwrap();
        assert_eq!(h.title, "Release sync");
        assert_eq!(h.date.as_deref(), Some("2026-12-18"));
        assert_eq!(h.time.as_deref(), Some("15:00"));
        assert_eq!(h.minutes, Some(30));
        assert_eq!(h.people, ["Ana", "Ben"]);
    }

    #[test]
    fn missing_values_stay_empty() {
        let a = "<think>x</think>MEETING: yes\nTITLE: Sync\nDAY: none\nTIME: none\nMINUTES: none\nPEOPLE: none";
        let h = parse_answer(a, NOW).unwrap();
        assert_eq!(
            (h.date, h.time, h.minutes, h.people.len()),
            (None, None, None, 0)
        );
    }

    #[test]
    fn no_meeting_gives_none() {
        assert!(parse_answer("MEETING: no\nTITLE: none", NOW).is_none());
        assert!(parse_answer("MEETING: yes\nTITLE: none", NOW).is_none());
        assert!(parse_answer("I cannot help", NOW).is_none());
    }

    #[test]
    fn bad_values_are_dropped() {
        let a = "MEETING: yes\nTITLE: Sync\nDAY: 2026-12-10\nTIME: 25:00\nMINUTES: 9000";
        let h = parse_answer(a, NOW).unwrap();
        assert_eq!((h.date, h.time, h.minutes), (None, None, None));
        let b = "MEETING: yes\nTITLE: Sync\nDAY: 2026-02-30\nTIME: 9:05\nMINUTES: 45 minutes";
        let h = parse_answer(b, NOW).unwrap();
        assert_eq!(
            (h.date, h.time.as_deref(), h.minutes),
            (None, Some("09:05"), Some(45))
        );
    }

    #[test]
    fn the_title_starts_with_a_capital() {
        let h = parse_answer("MEETING: yes\nTITLE: budget call", NOW).unwrap();
        assert_eq!(h.title, "Budget call");
    }

    #[test]
    fn marks_around_keys_are_ignored() {
        let a = "- **MEETING:** Yes.\n- **TITLE:** Review\n**DAY:** today";
        let h = parse_answer(a, NOW).unwrap();
        assert_eq!(
            (h.title.as_str(), h.date.as_deref()),
            ("Review", Some("2026-12-17"))
        );
    }

    #[test]
    fn the_prompt_holds_the_calendar_and_the_newest_lines() {
        let mut e = MockEngine::new("MEETING: yes\nTITLE: Sync\nDAY: tomorrow");
        let prompts = e.prompts();
        let lines: Vec<ChatLine> = (0..12).map(|i| line("Ana", &format!("line {i}"))).collect();
        let h = extract_meeting(&mut e, &lines, NOW, &AtomicBool::new(false))
            .unwrap()
            .unwrap();
        assert_eq!(h.date.as_deref(), Some("2026-12-18"));
        let p = prompts.lock().unwrap();
        assert!(p[0].0.contains("Today is 2026-12-17, a Thursday."));
        assert!(p[0].0.contains("The current time is 14:30"));
        assert!(!p[0].1.contains("line 3\n"));
        assert!(p[0].1.contains("Ana: line 11"));
    }

    #[test]
    fn empty_and_cancelled_chats_fail() {
        let c = AtomicBool::new(false);
        let mut e = MockEngine::new("x");
        assert!(matches!(
            extract_meeting(&mut e, &[line("A", "  ")], NOW, &c),
            Err(Error::Empty)
        ));
        assert!(matches!(
            extract_meeting(&mut e, &[line("A", "hi")], NOW, &AtomicBool::new(true)),
            Err(Error::Cancelled)
        ));
    }
}
