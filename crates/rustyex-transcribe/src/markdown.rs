//! Writes a transcript as Markdown.

use crate::session::Line;
use chrono::{DateTime, Duration, FixedOffset};

/// Builds the Markdown text. Each line shows the clock time and the speaker.
pub fn render(title: &str, started: DateTime<FixedOffset>, lines: &[Line]) -> String {
    let mut out = String::new();
    out.push_str("# ");
    out.push_str(&one_line(title));
    out.push_str("\n\n");
    out.push_str(&format!("Date: {}\n\n", started.format("%Y-%m-%d %H:%M")));
    out.push_str("Transcribed on this computer by rustyex. The text may contain errors.\n\n");
    for l in lines {
        let at = started + Duration::milliseconds((l.start * 1000.0) as i64);
        out.push_str(&format!(
            "- {} **{}**: {}\n",
            at.format("%H:%M:%S"),
            escape(&one_line(&l.speaker)),
            one_line(&l.text)
        ));
    }
    out
}

/// A file name stem like "2026-12-17 1530 Weekly sync". It has no path separators.
pub fn file_stem(title: &str, started: DateTime<FixedOffset>) -> String {
    let cleaned: String = title
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').trim();
    let cleaned: String = cleaned.chars().take(80).collect();
    let date = started.format("%Y-%m-%d %H%M");
    if cleaned.is_empty() {
        format!("{date} Meeting")
    } else {
        format!("{date} {cleaned}")
    }
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if matches!(c, '\\' | '*' | '_' | '[' | ']' | '<' | '>' | '`' | '#') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Source;

    fn start() -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339("2026-12-17T15:30:00+01:00").unwrap()
    }

    #[test]
    fn renders_title_date_and_lines() {
        let lines = vec![
            Line {
                start: 5.2,
                end: 8.0,
                speaker: "Priya Nair".into(),
                source: Source::Remote,
                text: "Good\nmorning.".into(),
            },
            Line {
                start: 65.0,
                end: 70.0,
                speaker: "a_b*".into(),
                source: Source::Me,
                text: "Hi.".into(),
            },
        ];
        let md = render("Weekly sync", start(), &lines);
        assert_eq!(
            md,
            "# Weekly sync\n\nDate: 2026-12-17 15:30\n\nTranscribed on this computer by rustyex. The text may contain errors.\n\n- 15:30:05 **Priya Nair**: Good morning.\n- 15:31:05 **a\\_b\\***: Hi.\n"
        );
    }

    #[test]
    fn file_stem_is_safe() {
        assert_eq!(
            file_stem("Team/Sync: Q4", start()),
            "2026-12-17 1530 TeamSync Q4"
        );
        assert_eq!(file_stem(" ..", start()), "2026-12-17 1530 Meeting");
    }
}
