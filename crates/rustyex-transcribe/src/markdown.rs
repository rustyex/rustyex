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

/// One transcript line read back from the Markdown text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedLine {
    /// Position among the transcript lines, counted from 0. The UI uses the same count.
    pub index: usize,
    /// Clock time as "HH:MM:SS".
    pub time: String,
    pub speaker: String,
    pub text: String,
}

/// Reads the transcript lines of a file that `render` wrote. Other lines are skipped.
pub fn parse_lines(md: &str) -> Vec<ParsedLine> {
    let mut out = Vec::new();
    for raw in md.lines() {
        let Some(rest) = raw.strip_prefix("- ") else { continue };
        let Some((time, rest)) = rest.split_once(' ') else { continue };
        if !is_clock(time) {
            continue;
        }
        let Some(rest) = rest.strip_prefix("**") else { continue };
        let Some((speaker, text)) = split_speaker(rest) else { continue };
        out.push(ParsedLine {
            index: out.len(),
            time: time.to_string(),
            speaker: unescape(speaker),
            text: text.trim().to_string(),
        });
    }
    out
}

fn is_clock(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 8
        && b[2] == b':'
        && b[5] == b':'
        && b.iter().enumerate().all(|(i, c)| i == 2 || i == 5 || c.is_ascii_digit())
}

/// Splits "Name**: text" at the first closing "**:" that is not escaped.
fn split_speaker(s: &str) -> Option<(&str, &str)> {
    let mut escaped = false;
    for (i, c) in s.char_indices() {
        if escaped {
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else if s[i..].starts_with("**:") {
            return Some((&s[..i], &s[i + 3..]));
        }
    }
    None
}

fn unescape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(n) = chars.next() {
                out.push(n);
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// Lines in which every word of `query` appears in the speaker or the text.
/// Case does not matter. An empty query matches nothing.
pub fn search_lines(md: &str, query: &str) -> Vec<ParsedLine> {
    let terms: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
    if terms.is_empty() {
        return Vec::new();
    }
    parse_lines(md)
        .into_iter()
        .filter(|l| {
            let hay = format!("{} {}", l.speaker, l.text).to_lowercase();
            terms.iter().all(|t| hay.contains(t.as_str()))
        })
        .collect()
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
    fn parse_reads_back_what_render_wrote() {
        let lines = vec![
            Line { start: 5.0, end: 8.0, speaker: "a_b*".into(), source: Source::Remote, text: "Good: morning **all**.".into() },
            Line { start: 65.0, end: 70.0, speaker: "Me".into(), source: Source::Me, text: "Hi.".into() },
        ];
        let md = render("T", start(), &lines);
        let parsed = parse_lines(&md);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].index, 0);
        assert_eq!(parsed[0].time, "15:30:05");
        assert_eq!(parsed[0].speaker, "a_b*");
        assert_eq!(parsed[0].text, "Good: morning **all**.");
        assert_eq!(parsed[1].time, "15:31:05");
    }

    #[test]
    fn search_needs_every_word_and_ignores_case() {
        let lines = vec![
            Line { start: 0.0, end: 1.0, speaker: "Priya".into(), source: Source::Remote, text: "Move the Migration to next week".into() },
            Line { start: 9.0, end: 10.0, speaker: "Sam".into(), source: Source::Me, text: "The deploy starts at eleven".into() },
        ];
        let md = render("T", start(), &lines);
        assert_eq!(search_lines(&md, "migration WEEK").len(), 1);
        assert_eq!(search_lines(&md, "priya deploy").len(), 0);
        assert_eq!(search_lines(&md, "sam").len(), 1);
        assert_eq!(search_lines(&md, "sam")[0].index, 1);
        assert!(search_lines(&md, "  ").is_empty());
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
