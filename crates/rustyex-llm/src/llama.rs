//! The llama.cpp engine. It runs on the GPU through Metal on Apple silicon.

use crate::{Engine, Error, Result};
use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::LlamaModel;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::sampling::LlamaSampler;
use std::num::NonZeroU32;
use std::path::Path;
use std::sync::OnceLock;

/// Tokens of the prompt and the answer together.
const N_CTX: u32 = 8192;
const N_BATCH: usize = 1024;

static BACKEND: OnceLock<std::result::Result<LlamaBackend, String>> = OnceLock::new();

fn backend() -> Result<&'static LlamaBackend> {
    BACKEND
        .get_or_init(|| {
            let mut b = LlamaBackend::init().map_err(|e| e.to_string())?;
            b.void_logs();
            Ok(b)
        })
        .as_ref()
        .map_err(|e| Error::Engine(e.clone()))
}

fn engine_err(e: impl std::fmt::Display) -> Error {
    Error::Engine(e.to_string())
}

pub struct LlamaEngine {
    model: LlamaModel,
    no_think: bool,
}

impl LlamaEngine {
    /// Loads a GGUF file. `no_think` ends the prompt with an empty think block, as Qwen3 expects.
    pub fn load(path: &Path, no_think: bool) -> Result<Self> {
        let backend = backend()?;
        let params = LlamaModelParams::default().with_n_gpu_layers(999);
        let model = LlamaModel::load_from_file(backend, path, &params).map_err(engine_err)?;
        Ok(Self { model, no_think })
    }
}

/// The ChatML prompt that Qwen models use.
fn chatml(system: &str, user: &str, no_think: bool) -> String {
    let mut s = format!(
        "<|im_start|>system\n{system}<|im_end|>\n<|im_start|>user\n{user}<|im_end|>\n<|im_start|>assistant\n"
    );
    if no_think {
        s.push_str("<think>\n\n</think>\n\n");
    }
    s
}

impl Engine for LlamaEngine {
    fn generate(
        &mut self,
        system: &str,
        user: &str,
        max_tokens: usize,
        on_text: &mut dyn FnMut(&str) -> bool,
    ) -> Result<()> {
        let backend = backend()?;
        let params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(N_CTX))
            .with_n_batch(N_BATCH as u32);
        let mut ctx = self.model.new_context(backend, params).map_err(engine_err)?;
        let vocab = self.model.vocab();
        let prompt = chatml(system, user, self.no_think);
        let tokens = vocab.tokenize(prompt.as_bytes(), false, true);
        if tokens.len() + max_tokens > N_CTX as usize {
            return Err(Error::TooLong);
        }
        let started = std::time::Instant::now();
        let mut batch = LlamaBatch::new(N_BATCH, 1);
        let last = tokens.len() - 1;
        for (n, chunk) in tokens.chunks(N_BATCH).enumerate() {
            batch.clear();
            for (i, t) in chunk.iter().enumerate() {
                let pos = n * N_BATCH + i;
                batch
                    .add(*t, pos as i32, &[0], pos == last)
                    .map_err(engine_err)?;
            }
            ctx.decode(&mut batch).map_err(engine_err)?;
        }
        let mut sampler = LlamaSampler::chain_simple([
            LlamaSampler::top_k(40),
            LlamaSampler::top_p(0.9, 1),
            LlamaSampler::temp(0.3),
            LlamaSampler::dist(1234),
        ]);
        let mut pos = tokens.len() as i32;
        let mut pending: Vec<u8> = Vec::new();
        let mut made = 0usize;
        while made < max_tokens {
            let token = sampler.sample(&ctx, batch.n_tokens() - 1);
            sampler.accept(token);
            if vocab.is_eog(token) {
                break;
            }
            made += 1;
            pending.extend(vocab.token_to_piece(token, false, None));
            match std::str::from_utf8(&pending) {
                Ok(s) => {
                    let go = s.is_empty() || on_text(s);
                    pending.clear();
                    if !go {
                        break;
                    }
                }
                Err(e) => {
                    let ok = e.valid_up_to();
                    let go = ok == 0 || on_text(std::str::from_utf8(&pending[..ok]).unwrap_or(""));
                    if !go {
                        break;
                    }
                    if e.error_len().is_some() {
                        pending.clear();
                    } else {
                        pending.drain(..ok);
                    }
                }
            }
            batch.clear();
            batch.add(token, pos, &[0], true).map_err(engine_err)?;
            pos += 1;
            ctx.decode(&mut batch).map_err(engine_err)?;
        }
        tracing::info!(
            "llm: {} prompt tokens, {} new tokens, {} ms",
            tokens.len(),
            made,
            started.elapsed().as_millis()
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chatml_ends_with_an_empty_think_block_for_qwen3() {
        let p = chatml("sys", "usr", true);
        assert!(p.starts_with("<|im_start|>system\nsys<|im_end|>"));
        assert!(p.ends_with("<|im_start|>assistant\n<think>\n\n</think>\n\n"));
        assert!(chatml("a", "b", false).ends_with("assistant\n"));
    }

    /// Runs a real model. Set RUSTYEX_LLM_TEST_MODEL to a GGUF file of a Qwen instruct model.
    #[test]
    #[ignore]
    fn a_real_model_answers() {
        let Ok(path) = std::env::var("RUSTYEX_LLM_TEST_MODEL") else {
            return;
        };
        let mut e = LlamaEngine::load(Path::new(&path), false).unwrap();
        let mut out = String::new();
        e.generate("You are a helpful assistant.", "Say hello in one short sentence.", 32, &mut |t| {
            out.push_str(t);
            true
        })
        .unwrap();
        assert!(!out.trim().is_empty());
        println!("{out}");
    }

    /// Runs a real transcript summary. Same variable as above.
    #[test]
    #[ignore]
    fn a_real_model_summarizes_a_transcript() {
        use crate::summarize::{Event, Line, summarize_transcript};
        use std::sync::atomic::AtomicBool;
        let Ok(path) = std::env::var("RUSTYEX_LLM_TEST_MODEL") else {
            return;
        };
        let mut e = LlamaEngine::load(Path::new(&path), false).unwrap();
        let l = |s: &str, t: &str| Line { speaker: s.into(), text: t.into() };
        let lines = [
            l("Ana", "Good morning. Let's plan the release."),
            l("Ben", "The deploy of version 2.14 starts at eleven."),
            l("Ana", "Can we move the migration to next week?"),
            l("Ben", "Yes. I will update the ticket today."),
            l("Ana", "Good. Then we decided to ship without the migration. Carla will write the release notes by Friday."),
        ];
        let mut streamed = String::new();
        let out = summarize_transcript(&mut e, "Release sync", &lines, &AtomicBool::new(false), &mut |ev| {
            if let Event::Text(t) = ev {
                streamed.push_str(&t);
            }
        })
        .unwrap();
        println!("{out}");
        assert!(!out.is_empty());
        let items = out.split("## Action items").nth(1).unwrap_or("");
        for line in items.lines().filter(|l| !l.trim().is_empty()) {
            assert!(line.starts_with("- ") || line.trim() == "None.", "bad action line: {line}");
        }
    }

    fn model() -> Option<LlamaEngine> {
        let path = std::env::var("RUSTYEX_LLM_TEST_MODEL").ok()?;
        Some(LlamaEngine::load(Path::new(&path), true).unwrap())
    }

    fn space() -> [crate::summarize::UnreadSpace; 1] {
        use crate::summarize::{UnreadMessage, UnreadSpace};
        let m = |a: &str, t: &str| UnreadMessage { author: a.into(), time: "09:10".into(), text: t.into(), mentions_me: false };
        [UnreadSpace {
            title: "Release".into(),
            messages: vec![
                m("Ana", "Can we ship 2.14 today?"),
                m("Ben", "Yes, but the migration is not ready."),
                m("Ana", "Then we ship without it. Ben, please update the ticket."),
            ],
        }]
    }

    /// Runs a real range summary.
    #[test]
    #[ignore]
    fn a_real_model_summarizes_a_range() {
        use crate::summarize::{Scope, summarize_messages};
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        let out = summarize_messages(&mut e, &space(), &Scope::Range("the last day".into()), &AtomicBool::new(false), &mut |_| {}).unwrap();
        println!("RANGE:\n{out}");
        assert!(!out.is_empty());
    }

    /// Runs a real thread summary.
    #[test]
    #[ignore]
    fn a_real_model_summarizes_a_thread() {
        use crate::summarize::{Scope, summarize_messages};
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        let out = summarize_messages(&mut e, &space(), &Scope::Thread, &AtomicBool::new(false), &mut |_| {}).unwrap();
        println!("THREAD:\n{out}");
        assert!(!out.is_empty());
    }

    /// Runs a real rewrite of a draft with each preset.
    #[test]
    #[ignore]
    fn a_real_model_rewrites_a_draft() {
        use crate::assist::{Preset, rewrite};
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        let draft = "hey @Ben i think teh deploy is ready, can u check the ticket before we go live tomorow?";
        for (name, p) in [("spelling", Preset::FixSpelling), ("shorter", Preset::Shorter), ("formal", Preset::MoreFormal), ("friendly", Preset::MoreFriendly)] {
            let out = rewrite(&mut e, p, draft, &AtomicBool::new(false)).unwrap();
            println!("REWRITE {name}:\n{out}");
            assert!(!out.is_empty());
        }
    }

    /// Runs real questions over a small fixture set. One question has an answer and one has none.
    #[test]
    #[ignore]
    fn a_real_model_answers_questions_with_citations() {
        use crate::ask::{NOT_FOUND, Source as AskSource, answer, keywords, score};
        use crate::summarize::Event;
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        let s = |space: &str, author: &str, date: &str, text: &str| AskSource { space: space.into(), author: author.into(), date: date.into(), text: text.into() };
        let all = [
            s("Release", "Ana", "2026-12-14 09:10", "Can we ship 2.14 this week?"),
            s("Release", "Ben", "2026-12-14 09:12", "Yes, but the migration is not ready. The deploy of 2.14 starts Thursday at eleven."),
            s("Release", "Ana", "2026-12-14 09:20", "Then we ship without the migration. Ben, please update the ticket PLAT-88."),
            s("Design", "Carla", "2026-12-15 14:02", "The new logo files are in the shared folder. Please check the dark variant."),
            s("Design", "Dan", "2026-12-15 14:30", "The dark variant has too little contrast. I will fix it by Friday."),
            s("Lunch", "Eli", "2026-12-16 11:45", "Who joins for pizza at noon?"),
            s("Lunch", "Fay", "2026-12-16 11:47", "Me. And I bring the cake for Ana's birthday."),
            s("Ops", "Gus", "2026-12-16 16:00", "The database backup runs every night at two. Retention is 14 days."),
            s("Ops", "Hana", "2026-12-16 16:05", "We should raise the retention to 30 days after the audit."),
        ];
        for (question, expect_found) in [
            ("When does the deploy of 2.14 start and who updates the ticket?", true),
            ("How long do we keep database backups, and is a change planned?", true),
            ("What is the budget for the team offsite?", false),
        ] {
            let words = keywords(question);
            let mut picked: Vec<AskSource> = all.iter().filter(|m| score(&m.text, &words) > 0).cloned().collect();
            if !expect_found {
                // The retrieval of a real run finds loosely related messages. Give two of them.
                picked = vec![all[5].clone(), all[3].clone()];
            }
            let mut streamed = String::new();
            let out = answer(&mut e, question, &picked, &AtomicBool::new(false), &mut |ev| {
                if let Event::Text(t) = ev {
                    streamed.push_str(&t);
                }
            })
            .unwrap();
            println!("QUESTION: {question}\nKEYWORDS: {words:?}\nSOURCES: {}\nANSWER: {out}\n", picked.len());
            assert!(!out.is_empty());
            if expect_found {
                assert!(out.contains('['), "no citation in: {out}");
            } else {
                assert_eq!(out, NOT_FOUND);
            }
        }
    }

    /// Runs real chats through the meeting finder. Three chats hold a meeting and one does not.
    #[test]
    #[ignore]
    fn a_real_model_finds_meetings() {
        use crate::meeting::{ChatLine, LocalNow, extract_meeting};
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        // 2026-12-17 is a Thursday.
        let now = LocalNow { year: 2026, month: 12, day: 17, hour: 10, minute: 20 };
        let l = |a: &str, t: &str| ChatLine { author: a.into(), text: t.into() };
        let chats = [
            (vec![l("Ana", "Did you see the new design?"), l("Ben", "Yes. Let's meet tomorrow at 3 to go through it."), l("Ana", "Works for me.")], Some(("2026-12-18", "15:00"))),
            (vec![l("Carla", "Can we have a call with Dan on Monday at 9:30 about the budget? One hour should do."), l("Dan", "Fine.")], Some(("2026-12-21", "09:30"))),
            (vec![l("Eli", "Treffen wir uns am Freitag um 14 Uhr zum Release Review?"), l("Fay", "Ja, passt.")], Some(("2026-12-18", "14:00"))),
            (vec![l("Gus", "The backup runs every night."), l("Hana", "Thanks, and the logs look fine.")], None),
        ];
        for (lines, expect) in chats {
            let hint = extract_meeting(&mut e, &lines, now, &AtomicBool::new(false)).unwrap();
            println!("CHAT: {lines:?}\nHINT: {hint:?}\n");
            match (hint, expect) {
                (Some(h), Some((date, time))) => {
                    assert_eq!(h.date.as_deref(), Some(date), "date of {h:?}");
                    assert_eq!(h.time.as_deref(), Some(time), "time of {h:?}");
                    assert!(!h.title.is_empty());
                }
                (None, None) => {}
                (got, want) => panic!("got {got:?}, wanted {want:?}"),
            }
        }
    }

    /// Runs a real translation.
    #[test]
    #[ignore]
    fn a_real_model_translates() {
        use crate::assist::translate;
        use std::sync::atomic::AtomicBool;
        let Some(mut e) = model() else { return };
        let out = translate(&mut e, "German", "Hi @Ben, the deploy of **2.14** starts at eleven. See https://example.com/x", &AtomicBool::new(false)).unwrap();
        println!("TRANSLATE:\n{out}");
        assert!(!out.is_empty());
    }
}
