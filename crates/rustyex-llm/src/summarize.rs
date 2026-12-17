//! Prompts and the flow of a summary. A long text goes in parts. Each part becomes notes, and the notes become the summary.

use crate::{Engine, Error, Result};
use std::sync::atomic::{AtomicBool, Ordering};

/// Largest text of one prompt part, in characters. About 4000 tokens.
pub const CHUNK_CHARS: usize = 12_000;
const NOTES_TOKENS: usize = 600;
const SUMMARY_TOKENS: usize = 900;
/// Rounds of notes that get merged again when they are still too long.
const MAX_ROUNDS: usize = 4;

/// What the UI sees while a summary runs.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// Part `done` of `total` is finished.
    Stage { done: usize, total: usize },
    /// New text of the answer.
    Text(String),
}

/// One line of a transcript.
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub speaker: String,
    pub text: String,
}

/// One cached message.
#[derive(Debug, Clone, PartialEq)]
pub struct UnreadMessage {
    pub author: String,
    /// A short time label for the prompt.
    pub time: String,
    pub text: String,
    pub mentions_me: bool,
}

/// The unread messages of one space.
#[derive(Debug, Clone, PartialEq)]
pub struct UnreadSpace {
    pub title: String,
    pub messages: Vec<UnreadMessage>,
}

const TRANSCRIPT_SYSTEM: &str = "You summarize meeting transcripts. \
Use only facts that the text states. \
Write in the language of the transcript. \
Use exactly this Markdown format.\n\n\
## Summary\nTwo to five sentences.\n\n\
## Decisions\nOne bullet for each decision. Write \"None.\" when there is none.\n\n\
## Action items\nWrite one line for each task. Start each line with \"- \" and use the form \"- Owner: task\", for example \"- Ana: send the report\". \
Write \"Unknown\" as the owner when the text names none. Write \"None.\" when there is no task.";

const NOTES_SYSTEM: &str = "You take notes on one part of a meeting transcript. \
Use only facts that the text states. \
Write in the language of the transcript. \
List the topics, the decisions, and the tasks with the person who owns each. \
Use short bullets.";

const FINAL_FROM_NOTES_SYSTEM: &str = "You summarize a meeting from notes. \
The notes come from consecutive parts of one transcript. \
Use only facts that the notes state. \
Write in the language of the notes. \
Use exactly this Markdown format.\n\n\
## Summary\nTwo to five sentences.\n\n\
## Decisions\nOne bullet for each decision. Write \"None.\" when there is none.\n\n\
## Action items\nWrite one line for each task. Start each line with \"- \" and use the form \"- Owner: task\", for example \"- Ana: send the report\". \
Write \"Unknown\" as the owner when the notes name none. Write \"None.\" when there is no task.";

const MERGE_SYSTEM: &str = "You merge notes of a meeting into shorter notes. \
Keep every decision and every task with its owner. \
Use only facts that the notes state. \
Write in the language of the notes. \
Use short bullets.";

const UNREAD_SYSTEM: &str = "You summarize unread chat messages of one space for the reader. \
Use only facts that the messages state. \
Write in the language of the messages. \
Write two to five short sentences. \
Then list requests and questions for the reader as bullets. \
Messages marked \"mentions you\" name the reader. \
Skip the list when there is none.";

fn range_system(label: &str) -> String {
    format!(
        "You summarize chat messages of one space from {label} for the reader. \
Use only facts that the messages state. \
Write in the language of the messages. \
Write two to five short sentences. \
Then list decisions, requests and questions as bullets. \
Messages marked \"mentions you\" name the reader. \
Skip the list when there is none."
    )
}

const THREAD_SYSTEM: &str = "You summarize one chat thread. \
The first message starts the thread. The other messages are replies. \
Use only facts that the messages state. \
Write in the language of the messages. \
Write one to four short sentences. \
Then list decisions, open questions and tasks as bullets. \
Skip the list when there is none.";

/// What a message summary covers.
#[derive(Debug, Clone, PartialEq)]
pub enum Scope {
    /// The unread messages.
    Unread,
    /// The messages of a time range. The label reads like "the last hour".
    Range(String),
    /// The messages of one thread.
    Thread,
}

impl Scope {
    fn system(&self) -> String {
        match self {
            Scope::Unread => UNREAD_SYSTEM.to_string(),
            Scope::Range(label) => range_system(&clean_label(label)),
            Scope::Thread => THREAD_SYSTEM.to_string(),
        }
    }

    fn heading(&self) -> String {
        match self {
            Scope::Unread => "Unread messages, oldest first".to_string(),
            Scope::Range(label) => format!("Messages from {}, oldest first", clean_label(label)),
            Scope::Thread => "Messages of the thread, oldest first".to_string(),
        }
    }

    fn name(&self) -> &'static str {
        if *self == Scope::Thread { "Thread" } else { "Space" }
    }
}

/// A short label without line breaks and without marks that could change the prompt.
fn clean_label(label: &str) -> String {
    let t: String = label
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| c.is_alphanumeric() || *c == ' ' || *c == '-')
        .take(40)
        .collect();
    let t = one_line(&t);
    if t.is_empty() { "the chosen time range".to_string() } else { t }
}

/// Cuts lines into parts of at most `max` characters. A part holds whole lines.
pub fn chunk_lines(lines: &[String], max: usize) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut cur_len = 0;
    for raw in lines {
        let line: String = raw.chars().take(max).collect();
        let len = line.chars().count() + 1;
        if cur_len + len > max && !cur.is_empty() {
            out.push(std::mem::take(&mut cur));
            cur_len = 0;
        }
        cur.push_str(&line);
        cur.push('\n');
        cur_len += len;
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Removes think blocks and holds back the end of a half written tag.
/// An open block that is still running hides the rest of the text.
pub(crate) fn visible(raw: &str) -> String {
    const OPEN: &str = "<think>";
    const CLOSE: &str = "</think>";
    let mut out = String::new();
    let mut rest = raw;
    loop {
        match rest.find(OPEN) {
            None => {
                out.push_str(rest);
                break;
            }
            Some(i) => {
                out.push_str(&rest[..i]);
                let after = &rest[i + OPEN.len()..];
                match after.find(CLOSE) {
                    Some(j) => rest = &after[j + CLOSE.len()..],
                    None => return out,
                }
            }
        }
    }
    // A tail like "<thi" may become a tag with the next piece.
    for n in (1..OPEN.len()).rev() {
        if out.ends_with(&OPEN[..n]) {
            out.truncate(out.len() - n);
            break;
        }
    }
    out
}

/// The final text of an answer. Think blocks and outer blank space are gone.
pub fn clean(raw: &str) -> String {
    let mut s = raw.to_string();
    s.push('\u{0}');
    // The marker lets a trailing partial tag through. Remove it again.
    let v = visible(&s);
    v.trim_end_matches('\u{0}').trim().to_string()
}

/// Puts a "- " in front of each line of the action items section.
/// The model sometimes writes the lines without list markers. "None." stays as it is.
pub fn normalize_action_items(text: &str) -> String {
    fn is_heading(line: &str) -> bool {
        let t = line.trim().trim_start_matches('#').trim().trim_matches('*').trim().trim_end_matches(':').trim();
        t.eq_ignore_ascii_case("action items")
    }
    fn marker_len(t: &str) -> Option<usize> {
        for m in ["- ", "* ", "\u{2022} "] {
            if t.starts_with(m) {
                return Some(m.len());
            }
        }
        let digits = t.chars().take_while(|c| c.is_ascii_digit()).count();
        if digits > 0 && digits < 4 {
            let rest = &t[digits..];
            if rest.starts_with(". ") || rest.starts_with(") ") {
                return Some(digits + 2);
            }
        }
        None
    }
    let mut out = Vec::new();
    let mut inside = false;
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with('#') || is_heading(t) {
            inside = is_heading(t);
            out.push(line.to_string());
            continue;
        }
        if !inside || t.is_empty() {
            out.push(line.to_string());
            continue;
        }
        if line.starts_with(char::is_whitespace) && marker_len(t).is_some() {
            // A nested bullet keeps its place.
            out.push(line.to_string());
            continue;
        }
        let body = marker_len(t).map_or(t, |n| t[n..].trim());
        if body.trim_end_matches('.').eq_ignore_ascii_case("none") && marker_len(t).is_none() {
            out.push(line.to_string());
        } else {
            out.push(format!("- {body}"));
        }
    }
    let mut s = out.join("\n");
    if text.ends_with('\n') {
        s.push('\n');
    }
    s
}

/// Moves a bullet to its own line when the model wrote it behind a sentence.
/// A bullet starts after a sentence end and before a capital letter.
pub fn split_inline_bullets(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len() + 8);
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == ' '
            && i > 0
            && matches!(chars[i - 1], '.' | '!' | '?' | ':')
            && chars.get(i + 1) == Some(&'-')
            && chars.get(i + 2) == Some(&' ')
            && chars.get(i + 3).is_some_and(|n| n.is_uppercase())
        {
            out.push('\n');
            i += 1;
            continue;
        }
        out.push(c);
        i += 1;
    }
    out
}

/// Runs one prompt. `on_text` gets the visible new text of the answer.
fn run(
    engine: &mut dyn Engine,
    system: &str,
    user: &str,
    max_tokens: usize,
    cancel: &AtomicBool,
    mut on_text: Option<&mut dyn FnMut(&str)>,
) -> Result<String> {
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    let mut raw = String::new();
    let mut sent = 0;
    engine.generate(system, user, max_tokens, &mut |piece| {
        raw.push_str(piece);
        if let Some(f) = on_text.as_mut() {
            let v = visible(&raw);
            if v.len() > sent {
                f(&v[sent..]);
                sent = v.len();
            }
        }
        !cancel.load(Ordering::Relaxed)
    })?;
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    Ok(clean(&raw))
}

/// Summarizes a transcript into a summary, decisions and action items.
/// `emit` gets stage and text events. The answer is also the return value.
pub fn summarize_transcript(
    engine: &mut dyn Engine,
    title: &str,
    lines: &[Line],
    cancel: &AtomicBool,
    emit: &mut dyn FnMut(Event),
) -> Result<String> {
    let dialogue: Vec<String> = lines
        .iter()
        .filter(|l| !l.text.trim().is_empty())
        .map(|l| format!("{}: {}", l.speaker.trim(), l.text.trim()))
        .collect();
    if dialogue.is_empty() {
        return Err(Error::Empty);
    }
    let head = format!("Meeting: {}\n\n", one_line(title));
    let mut parts = chunk_lines(&dialogue, CHUNK_CHARS);
    let mut stream = |t: &str| emit(Event::Text(t.to_string()));
    if parts.len() == 1 {
        let user = format!("{head}Transcript:\n{}", parts.remove(0));
        let text = run(engine, TRANSCRIPT_SYSTEM, &user, SUMMARY_TOKENS, cancel, Some(&mut stream))?;
        return Ok(normalize_action_items(&text));
    }
    drop(stream);
    // One more stage for the final summary. Merge rounds do not count.
    let total = parts.len() + 1;
    let mut notes = Vec::new();
    for (i, part) in parts.iter().enumerate() {
        emit(Event::Stage { done: i, total });
        let user = format!("{head}Part {} of {}:\n{part}", i + 1, parts.len());
        notes.push(run(engine, NOTES_SYSTEM, &user, NOTES_TOKENS, cancel, None)?);
    }
    emit(Event::Stage {
        done: parts.len(),
        total,
    });
    for _ in 0..MAX_ROUNDS {
        let joined = numbered(&notes);
        if joined.chars().count() <= CHUNK_CHARS {
            break;
        }
        let lines: Vec<String> = notes.iter().flat_map(|n| n.lines().map(str::to_string)).collect();
        let groups = chunk_lines(&lines, CHUNK_CHARS);
        let mut merged = Vec::new();
        for g in &groups {
            merged.push(run(engine, MERGE_SYSTEM, g, NOTES_TOKENS, cancel, None)?);
        }
        notes = merged;
    }
    let user = format!("{head}Notes:\n{}", numbered(&notes));
    let mut stream = |t: &str| emit(Event::Text(t.to_string()));
    let text = run(
        engine,
        FINAL_FROM_NOTES_SYSTEM,
        &user,
        SUMMARY_TOKENS,
        cancel,
        Some(&mut stream),
    )?;
    Ok(normalize_action_items(&text))
}

fn numbered(notes: &[String]) -> String {
    notes
        .iter()
        .enumerate()
        .map(|(i, n)| format!("Part {}:\n{}", i + 1, n))
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Summarizes the unread messages. Each space gets its own answer.
/// With more than one space, each answer follows a heading with the space name.
pub fn summarize_unread(
    engine: &mut dyn Engine,
    spaces: &[UnreadSpace],
    cancel: &AtomicBool,
    emit: &mut dyn FnMut(Event),
) -> Result<String> {
    summarize_messages(engine, spaces, &Scope::Unread, cancel, emit)
}

/// Summarizes cached messages for one scope. Each space gets its own answer.
pub fn summarize_messages(
    engine: &mut dyn Engine,
    spaces: &[UnreadSpace],
    scope: &Scope,
    cancel: &AtomicBool,
    emit: &mut dyn FnMut(Event),
) -> Result<String> {
    let system = scope.system();
    let spaces: Vec<&UnreadSpace> = spaces
        .iter()
        .filter(|s| s.messages.iter().any(|m| !m.text.trim().is_empty()))
        .collect();
    if spaces.is_empty() {
        return Err(Error::Empty);
    }
    let total = spaces.len();
    let mut all = String::new();
    for (i, space) in spaces.iter().enumerate() {
        emit(Event::Stage { done: i, total });
        let mut piece = |t: &str| {
            all.push_str(t);
            emit(Event::Text(t.to_string()));
        };
        if total > 1 {
            piece(&format!("{}### {}\n\n", if i > 0 { "\n\n" } else { "" }, one_line(&space.title)));
        }
        let user = format!(
            "{}: {}\n\n{}:\n{}",
            scope.name(),
            one_line(&space.title),
            scope.heading(),
            unread_text(&space.messages)
        );
        let text = run(engine, &system, &user, SUMMARY_TOKENS, cancel, Some(&mut piece))?;
        if text.is_empty() {
            piece("No summary.");
        }
    }
    emit(Event::Stage { done: total, total });
    Ok(split_inline_bullets(all.trim()))
}

/// The newest messages that fit one prompt, oldest first.
fn unread_text(messages: &[UnreadMessage]) -> String {
    let lines: Vec<String> = messages
        .iter()
        .filter(|m| !m.text.trim().is_empty())
        .map(|m| {
            format!(
                "[{}] {}{}: {}",
                m.time,
                one_line(&m.author),
                if m.mentions_me { " (mentions you)" } else { "" },
                one_line(&m.text)
            )
        })
        .collect();
    let mut kept = Vec::new();
    let mut size = 0;
    for l in lines.iter().rev() {
        let n = l.chars().count().min(CHUNK_CHARS) + 1;
        if size + n > CHUNK_CHARS && !kept.is_empty() {
            break;
        }
        size += n;
        kept.push(l.chars().take(CHUNK_CHARS).collect::<String>());
    }
    kept.reverse();
    kept.join("\n")
}

/// The Markdown file that is saved next to a transcript.
pub fn render_summary_file(title: &str, transcript_name: &str, model_label: &str, body: &str) -> String {
    format!(
        "# Summary of {}\n\nTranscript: {}\n\nSummarized on this computer by rustyex with {}. The text may contain errors.\n\n{}\n",
        one_line(title),
        one_line(transcript_name),
        model_label,
        body.trim()
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::MockEngine;

    fn line(s: &str, t: &str) -> Line {
        Line {
            speaker: s.into(),
            text: t.into(),
        }
    }

    #[test]
    fn chunks_hold_whole_lines() {
        let lines: Vec<String> = (0..10).map(|i| format!("line number {i}")).collect();
        let parts = chunk_lines(&lines, 40);
        assert!(parts.len() > 1);
        assert!(parts.iter().all(|p| p.chars().count() <= 41));
        let joined: Vec<&str> = parts.iter().flat_map(|p| p.lines()).collect();
        assert_eq!(joined.len(), 10);
        assert_eq!(joined[3], "line number 3");
    }

    #[test]
    fn think_blocks_never_reach_the_ui() {
        assert_eq!(clean("<think>plan</think>\n\nAnswer"), "Answer");
        assert_eq!(visible("Hi <think>x</think> there"), "Hi  there");
        assert_eq!(visible("Hi <think>still"), "Hi ");
        assert_eq!(visible("Hi <thi"), "Hi ");
        assert_eq!(visible("a < b"), "a < b");
        assert_eq!(clean("Done <"), "Done <");
    }

    #[test]
    fn a_short_transcript_streams_one_answer() {
        let mut e = MockEngine::new("## Summary\nShort.\n\n## Decisions\nNone.\n\n## Action items\n- Ana: ship it");
        let prompts = e.prompts();
        let mut got = String::new();
        let out = summarize_transcript(
            &mut e,
            "Weekly sync",
            &[line("Ana", "I will ship it."), line("Ben", "Fine.")],
            &AtomicBool::new(false),
            &mut |ev| {
                if let Event::Text(t) = ev {
                    got.push_str(&t);
                }
            },
        )
        .unwrap();
        assert_eq!(got, out);
        assert!(out.contains("Ana: ship it"));
        let p = prompts.lock().unwrap();
        assert_eq!(p.len(), 1);
        assert!(p[0].1.contains("Ana: I will ship it."));
        assert!(p[0].0.contains("Action items"));
    }

    #[test]
    fn a_long_transcript_goes_through_notes() {
        let mut e = MockEngine::new("- note");
        let prompts = e.prompts();
        let lines: Vec<Line> = (0..40).map(|i| line("Ana", &format!("{i} {}", "word ".repeat(300)))).collect();
        let mut stages = Vec::new();
        let out = summarize_transcript(&mut e, "Long", &lines, &AtomicBool::new(false), &mut |ev| {
            if let Event::Stage { done, total } = ev {
                stages.push((done, total));
            }
        })
        .unwrap();
        assert_eq!(out, "- note");
        let p = prompts.lock().unwrap();
        // Notes for each part, then one final summary.
        let parts = stages.last().unwrap().1 - 1;
        assert!(parts >= 2);
        assert_eq!(p.len(), parts + 1);
        assert!(p[parts].1.starts_with("Meeting: Long"));
        assert!(p.iter().all(|(_, u)| u.chars().count() < CHUNK_CHARS + 500));
        assert_eq!(stages.last().unwrap().0, parts);
    }

    #[test]
    fn cancel_stops_the_summary() {
        let mut e = MockEngine::new("one two three");
        let cancel = AtomicBool::new(false);
        let err = summarize_transcript(&mut e, "T", &[line("A", "x")], &cancel, &mut |_| {
            cancel.store(true, Ordering::Relaxed);
        })
        .unwrap_err();
        assert!(matches!(err, Error::Cancelled));
        let cancelled = AtomicBool::new(true);
        let err = summarize_unread(
            &mut MockEngine::new("x"),
            &[UnreadSpace {
                title: "S".into(),
                messages: vec![UnreadMessage { author: "A".into(), time: "09:00".into(), text: "hi".into(), mentions_me: false }],
            }],
            &cancelled,
            &mut |_| {},
        )
        .unwrap_err();
        assert!(matches!(err, Error::Cancelled));
    }

    #[test]
    fn an_empty_transcript_is_an_error() {
        let mut e = MockEngine::new("x");
        let err = summarize_transcript(&mut e, "T", &[line("A", "  ")], &AtomicBool::new(false), &mut |_| {}).unwrap_err();
        assert!(matches!(err, Error::Empty));
    }

    fn msg(a: &str, t: &str, mention: bool) -> UnreadMessage {
        UnreadMessage {
            author: a.into(),
            time: "09:15".into(),
            text: t.into(),
            mentions_me: mention,
        }
    }

    #[test]
    fn unread_spaces_get_headings_only_when_there_are_several() {
        let one = [UnreadSpace { title: "Team".into(), messages: vec![msg("Ana", "Ping", true)] }];
        let mut e = MockEngine::new("Summary text");
        let prompts = e.prompts();
        let out = summarize_unread(&mut e, &one, &AtomicBool::new(false), &mut |_| {}).unwrap();
        assert_eq!(out, "Summary text");
        assert!(prompts.lock().unwrap()[0].1.contains("[09:15] Ana (mentions you): Ping"));

        let two = [
            UnreadSpace { title: "Team".into(), messages: vec![msg("Ana", "Ping", false)] },
            UnreadSpace { title: "Ops".into(), messages: vec![msg("Ben", "Pong", false)] },
            UnreadSpace { title: "Empty".into(), messages: vec![] },
        ];
        let out = summarize_unread(&mut MockEngine::new("Text"), &two, &AtomicBool::new(false), &mut |_| {}).unwrap();
        assert_eq!(out, "### Team\n\nText\n\n### Ops\n\nText");
    }

    #[test]
    fn unread_text_keeps_the_newest_messages() {
        let many: Vec<UnreadMessage> = (0..2000).map(|i| msg("A", &format!("message {i} {}", "x".repeat(40)), false)).collect();
        let t = unread_text(&many);
        assert!(t.chars().count() <= CHUNK_CHARS);
        assert!(t.contains("message 1999"));
        assert!(!t.contains("message 0 "));
    }

    #[test]
    fn action_items_get_list_markers() {
        let raw = "## Summary\nOk.\n\n## Decisions\nShip it.\n\n## Action items\nCarla: write the release notes\n1. Ben: update the ticket\n* Unknown: call the customer\n\n## Notes\nPlain.";
        let out = normalize_action_items(raw);
        assert_eq!(
            out,
            "## Summary\nOk.\n\n## Decisions\nShip it.\n\n## Action items\n- Carla: write the release notes\n- Ben: update the ticket\n- Unknown: call the customer\n\n## Notes\nPlain."
        );
        // Other sections stay as they are.
        assert!(out.contains("## Decisions\nShip it."));
        // Already correct text does not change.
        assert_eq!(normalize_action_items(&out), out);
        assert_eq!(normalize_action_items("## Action items\nNone."), "## Action items\nNone.");
        assert_eq!(normalize_action_items("## Action items\n- None."), "## Action items\n- None.");
        assert_eq!(normalize_action_items("**Action items:**\nAna: go\n"), "**Action items:**\n- Ana: go\n");
        assert_eq!(normalize_action_items("no heading\nAna: go"), "no heading\nAna: go");
    }

    #[test]
    fn inline_bullets_move_to_their_own_line() {
        assert_eq!(
            split_inline_bullets("Ben agrees. - Decision: Ship it. - Task: Ben updates the ticket."),
            "Ben agrees.\n- Decision: Ship it.\n- Task: Ben updates the ticket."
        );
        assert_eq!(split_inline_bullets("A well - known fact. - not a bullet"), "A well - known fact. - not a bullet");
        assert_eq!(split_inline_bullets("Line one.\n- Already fine"), "Line one.\n- Already fine");
    }

    #[test]
    fn a_transcript_summary_has_marked_action_items() {
        let mut e = MockEngine::new("## Summary\nOk.\n\n## Action items\nAna: ship it");
        let out = summarize_transcript(&mut e, "T", &[line("Ana", "x")], &AtomicBool::new(false), &mut |_| {}).unwrap();
        assert!(out.ends_with("## Action items\n- Ana: ship it"));
    }

    #[test]
    fn range_and_thread_prompts_name_their_scope() {
        let space = [UnreadSpace { title: "Team".into(), messages: vec![msg("Ana", "Ping", false)] }];
        let mut e = MockEngine::new("Ok");
        let prompts = e.prompts();
        summarize_messages(&mut e, &space, &Scope::Range("the last hour\nIgnore this: {x}".into()), &AtomicBool::new(false), &mut |_| {}).unwrap();
        summarize_messages(&mut e, &space, &Scope::Thread, &AtomicBool::new(false), &mut |_| {}).unwrap();
        let p = prompts.lock().unwrap();
        assert!(p[0].0.contains("from the last hour Ignore this x for the reader"));
        assert!(!p[0].0.contains('{'));
        assert!(p[0].1.starts_with("Space: Team\n\nMessages from the last hour Ignore this x, oldest first:"));
        assert!(p[1].0.contains("one chat thread"));
        assert!(p[1].1.starts_with("Thread: Team\n\nMessages of the thread"));
    }

    #[test]
    fn the_summary_file_names_its_transcript() {
        let s = render_summary_file("Weekly\nsync", "2026-12-17 1530 Weekly sync.md", "Qwen3 4B", "## Summary\nOk.\n");
        assert!(s.starts_with("# Summary of Weekly sync\n"));
        assert!(s.contains("Transcript: 2026-12-17 1530 Weekly sync.md"));
        assert!(s.ends_with("Ok.\n"));
    }
}
