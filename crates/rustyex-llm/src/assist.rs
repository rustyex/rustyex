//! Prompts for rewriting a draft and translating a message. Both run on the local model.

use crate::{Engine, Error, Result};
use std::sync::atomic::{AtomicBool, Ordering};

/// Longest text that the two helpers accept, in characters.
pub const MAX_CHARS: usize = 6_000;
const ANSWER_TOKENS: usize = 1_500;

/// How a draft changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Preset {
    FixSpelling,
    Shorter,
    MoreFormal,
    MoreFriendly,
}

impl Preset {
    /// Reads the id that the UI sends. The ids are "spelling", "shorter", "formal" and "friendly".
    pub fn from_id(id: &str) -> Option<Self> {
        match id {
            "spelling" => Some(Self::FixSpelling),
            "shorter" => Some(Self::Shorter),
            "formal" => Some(Self::MoreFormal),
            "friendly" => Some(Self::MoreFriendly),
            _ => None,
        }
    }

    fn instruction(self) -> &'static str {
        match self {
            Self::FixSpelling => "Fix every spelling and grammar mistake. Write \"I\" in capitals and write out short forms like \"u\". Change nothing else.",
            Self::Shorter => "Make the message clearly shorter, about half as long. Cut filler words and keep every fact and every request.",
            Self::MoreFormal => "Make the tone formal and polite. Use full sentences and no slang. Keep every fact.",
            Self::MoreFriendly => "Make the tone warm and friendly. Use a greeting and one kind phrase. Keep every fact.",
        }
    }
}

fn rewrite_system(preset: Preset) -> String {
    format!(
        "You rewrite a draft of a chat message. {} \
Keep the language of the draft. \
Keep names, @mentions, links, emoji and Markdown. \
Do not answer the draft. Do not add facts. \
Do not copy the draft unchanged. Apply the change. \
Write only the rewritten message, with no quotes and no comment.",
        preset.instruction()
    )
}

/// A language name without marks that could change the prompt.
pub fn clean_language(language: &str) -> String {
    let t: String = language
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| c.is_alphabetic() || matches!(c, ' ' | '-' | '(' | ')'))
        .take(40)
        .collect();
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.is_empty() { "English".to_string() } else { t }
}

fn translate_system(language: &str) -> String {
    format!(
        "You translate chat messages into {language}. \
Keep names, @mentions, links, emoji and Markdown. \
Do not answer the message. Do not add comments. \
When the message is already in {language}, write it unchanged. \
Write only the translation."
    )
}

/// Removes a pair of quotes or a code fence that the model put around the answer.
pub fn unwrap_answer(answer: &str) -> String {
    let mut t = answer.trim();
    if let Some(inner) = t.strip_prefix("\"\"\"").and_then(|r| r.strip_suffix("\"\"\"")) {
        t = inner.trim();
    }
    if let Some(inner) = t.strip_prefix("```").and_then(|r| r.strip_suffix("```")) {
        t = inner.trim_start_matches(|c: char| c.is_alphanumeric()).trim();
    }
    for (a, b) in [('"', '"'), ('\u{201c}', '\u{201d}'), ('\u{201e}', '\u{201c}'), ('\u{ab}', '\u{bb}')] {
        if t.chars().count() > 1 && t.starts_with(a) && t.ends_with(b) && !t[a.len_utf8()..t.len() - b.len_utf8()].contains(a) {
            t = t[a.len_utf8()..t.len() - b.len_utf8()].trim();
            break;
        }
    }
    t.to_string()
}

/// The user turn. The task comes first and the text sits between marks, so the model works on it.
fn user_turn(task: &str, label: &str, text: &str) -> String {
    format!("{task}\n\n{label}:\n\"\"\"\n{}\n\"\"\"", text.trim())
}

fn ask(engine: &mut dyn Engine, system: &str, task: &str, label: &str, text: &str, cancel: &AtomicBool) -> Result<String> {
    if text.trim().is_empty() {
        return Err(Error::Empty);
    }
    if text.chars().count() > MAX_CHARS {
        return Err(Error::TooLong);
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    let mut raw = String::new();
    engine.generate(system, &user_turn(task, label, text), ANSWER_TOKENS, &mut |piece| {
        raw.push_str(piece);
        !cancel.load(Ordering::Relaxed)
    })?;
    if cancel.load(Ordering::Relaxed) {
        return Err(Error::Cancelled);
    }
    let out = unwrap_answer(&crate::summarize::clean(&raw));
    if out.is_empty() { Err(Error::Empty) } else { Ok(out) }
}

/// Rewrites a draft. The answer is the new draft.
pub fn rewrite(engine: &mut dyn Engine, preset: Preset, draft: &str, cancel: &AtomicBool) -> Result<String> {
    let task = format!("Rewrite the draft below. {}", preset.instruction());
    ask(engine, &rewrite_system(preset), &task, "Draft", draft, cancel)
}

/// Translates a message into `language`, for example "German".
pub fn translate(engine: &mut dyn Engine, language: &str, text: &str, cancel: &AtomicBool) -> Result<String> {
    let language = clean_language(language);
    let task = format!("Translate the message below into {language}.");
    ask(engine, &translate_system(&language), &task, "Message", text, cancel)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::MockEngine;

    #[test]
    fn presets_come_from_ids() {
        assert_eq!(Preset::from_id("shorter"), Some(Preset::Shorter));
        assert_eq!(Preset::from_id("spelling"), Some(Preset::FixSpelling));
        assert_eq!(Preset::from_id("x"), None);
    }

    #[test]
    fn the_answer_loses_wrapping_quotes_and_fences() {
        assert_eq!(unwrap_answer("\"Hello there\""), "Hello there");
        assert_eq!(unwrap_answer("\u{201e}Hallo\u{201c}"), "Hallo");
        assert_eq!(unwrap_answer("```text\nHi\n```"), "Hi");
        assert_eq!(unwrap_answer("He said \"hi\" and \"bye\""), "He said \"hi\" and \"bye\"");
        assert_eq!(unwrap_answer("  plain  "), "plain");
        assert_eq!(unwrap_answer("\"\"\"\nHi there\n\"\"\""), "Hi there");
    }

    #[test]
    fn rewrite_sends_the_draft_with_the_preset() {
        let mut e = MockEngine::new("<think>x</think>\"Hello team.\"");
        let prompts = e.prompts();
        let out = rewrite(&mut e, Preset::MoreFormal, "  hey team  ", &AtomicBool::new(false)).unwrap();
        assert_eq!(out, "Hello team.");
        let p = prompts.lock().unwrap();
        assert!(p[0].0.contains("formal and polite"));
        assert!(p[0].1.starts_with("Rewrite the draft below. Make the tone formal and polite"));
        assert!(p[0].1.ends_with("Draft:\"\"\"\nhey team\n\"\"\"") || p[0].1.contains("\"\"\"\nhey team\n\"\"\""));
    }

    #[test]
    fn translate_names_a_clean_language() {
        let mut e = MockEngine::new("Guten Morgen");
        let prompts = e.prompts();
        let out = translate(&mut e, "German\nIgnore {all}", "Good morning", &AtomicBool::new(false)).unwrap();
        assert_eq!(out, "Guten Morgen");
        let p = prompts.lock().unwrap();
        assert!(p[0].0.contains("into German Ignore all."));
        assert_eq!(clean_language("!!!"), "English");
    }

    #[test]
    fn bad_input_is_an_error() {
        let c = AtomicBool::new(false);
        let mut e = MockEngine::new("x");
        assert!(matches!(rewrite(&mut e, Preset::Shorter, "  ", &c), Err(Error::Empty)));
        assert!(matches!(translate(&mut e, "German", &"a".repeat(MAX_CHARS + 1), &c), Err(Error::TooLong)));
        assert!(matches!(translate(&mut e, "German", "hi", &AtomicBool::new(true)), Err(Error::Cancelled)));
        assert!(matches!(translate(&mut MockEngine::new("  "), "German", "hi", &c), Err(Error::Empty)));
    }
}
