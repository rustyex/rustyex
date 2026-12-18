//! Who and what gets attention. VIP people, focus mode and the sound of a space.
//!
//! The functions are pure. The desktop notifier, the dock badge and the tests call them.
//! The TypeScript twin is src/lib/attention.ts. Change both together.

use crate::NotifyLevel;
use crate::settings::Settings;

/// True when the person is on the VIP list.
pub fn is_vip(s: &Settings, person_id: Option<&str>) -> bool {
    person_id.is_some_and(|id| !id.is_empty() && s.vips.contains_key(id))
}

/// True while focus mode is on and its end time has not passed.
pub fn focus_active(s: &Settings, now_ms: i64) -> bool {
    s.focus_enabled && s.focus_until.is_none_or(|end| now_ms < end)
}

/// True when a space stays in the list during focus mode.
/// A space stays when it is in a chosen folder, or when it is a direct space with a VIP person.
pub fn room_in_focus(
    s: &Settings,
    folder: Option<&str>,
    is_direct: bool,
    person_id: Option<&str>,
) -> bool {
    if folder.is_some_and(|f| s.focus_folders.iter().any(|x| x == f)) {
        return true;
    }
    s.focus_vips && is_direct && is_vip(s, person_id)
}

/// The sound of a notification.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Sound {
    /// The default sound of the system.
    #[default]
    Default,
    /// No sound.
    Silent,
    /// A file name without the extension in the system sound folder, for example "Glass".
    System(String),
    /// A sound that rustyex makes itself, for example "chime".
    Builtin(String),
}

impl Sound {
    /// Reads the stored text. Unknown or broken text means the default sound.
    pub fn parse(text: &str) -> Self {
        let clean = |name: &str| {
            let ok = !name.is_empty()
                && name.len() <= 40
                && name
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '-' || c == '_');
            ok.then(|| name.to_owned())
        };
        match text.split_once(':') {
            Some(("system", name)) => clean(name).map_or(Self::Default, Self::System),
            Some(("builtin", name)) => clean(name).map_or(Self::Default, Self::Builtin),
            _ if text == "none" => Self::Silent,
            _ => Self::Default,
        }
    }
}

/// The sound that a space uses.
pub fn sound_for(s: &Settings, room_id: &str) -> Sound {
    s.space_sounds
        .get(room_id)
        .map_or(Sound::Default, |t| Sound::parse(t))
}

/// What the notifier knows about one new message.
#[derive(Debug, Clone)]
pub struct Incoming<'a> {
    pub room_id: &'a str,
    pub folder: Option<&'a str>,
    pub is_direct: bool,
    pub muted: bool,
    pub level: NotifyLevel,
    pub author_id: Option<&'a str>,
    pub mentions_me: bool,
}

/// How to show a notification.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decision {
    /// The system groups notifications with the same thread id. It is the space id.
    pub thread_id: String,
    /// A mention or a VIP message asks the system for the time sensitive level.
    pub time_sensitive: bool,
    pub sound: Sound,
}

/// Decides if a message raises a notification and how.
/// `dnd` is true while Do not disturb or quiet hours are on.
/// A VIP message passes `dnd` when the setting allows it. It never passes a muted space.
pub fn decide(s: &Settings, now_ms: i64, dnd: bool, m: &Incoming) -> Option<Decision> {
    let vip = is_vip(s, m.author_id);
    if dnd && !(vip && s.vip_through_quiet) {
        return None;
    }
    if !m.level.allows(m.muted, m.is_direct, m.mentions_me) {
        return None;
    }
    if focus_active(s, now_ms) {
        let in_folder = m
            .folder
            .is_some_and(|f| s.focus_folders.iter().any(|x| x == f));
        if !(in_folder || (s.focus_vips && vip)) {
            return None;
        }
    }
    Some(Decision {
        thread_id: m.room_id.to_owned(),
        time_sensitive: vip || m.mentions_me,
        sound: sound_for(s, m.room_id),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> Settings {
        Settings {
            vips: [("boss".to_string(), "Boss".to_string())].into(),
            ..Settings::default()
        }
    }

    fn msg<'a>() -> Incoming<'a> {
        Incoming {
            room_id: "r1",
            folder: None,
            is_direct: false,
            muted: false,
            level: NotifyLevel::All,
            author_id: Some("other"),
            mentions_me: false,
        }
    }

    #[test]
    fn plain_message_notifies_in_the_thread_of_its_space() {
        let d = decide(&settings(), 0, false, &msg()).unwrap();
        assert_eq!(d.thread_id, "r1");
        assert!(!d.time_sensitive);
        assert_eq!(d.sound, Sound::Default);
    }

    #[test]
    fn mention_and_vip_are_time_sensitive() {
        let mention = Incoming { mentions_me: true, ..msg() };
        assert!(decide(&settings(), 0, false, &mention).unwrap().time_sensitive);
        let vip = Incoming { author_id: Some("boss"), ..msg() };
        assert!(decide(&settings(), 0, false, &vip).unwrap().time_sensitive);
    }

    #[test]
    fn dnd_blocks_all_but_vip_when_allowed() {
        let vip = Incoming { author_id: Some("boss"), ..msg() };
        assert!(decide(&settings(), 0, true, &msg()).is_none());
        assert!(decide(&settings(), 0, true, &vip).is_some());
        let strict = Settings { vip_through_quiet: false, ..settings() };
        assert!(decide(&strict, 0, true, &vip).is_none());
    }

    #[test]
    fn vip_does_not_pass_a_muted_space_or_level_off() {
        let muted = Incoming { author_id: Some("boss"), muted: true, ..msg() };
        assert!(decide(&settings(), 0, false, &muted).is_none());
        let off = Incoming { author_id: Some("boss"), level: NotifyLevel::Off, ..msg() };
        assert!(decide(&settings(), 0, true, &off).is_none());
    }

    #[test]
    fn focus_keeps_chosen_folders_and_vips() {
        let s = Settings {
            focus_enabled: true,
            focus_folders: vec!["Work".into()],
            ..settings()
        };
        assert!(decide(&s, 0, false, &msg()).is_none());
        let work = Incoming { folder: Some("Work"), ..msg() };
        assert!(decide(&s, 0, false, &work).is_some());
        let vip = Incoming { author_id: Some("boss"), ..msg() };
        assert!(decide(&s, 0, false, &vip).is_some());
        let no_vips = Settings { focus_vips: false, ..s };
        assert!(decide(&no_vips, 0, false, &vip).is_none());
    }

    #[test]
    fn focus_ends_at_its_end_time() {
        let s = Settings {
            focus_enabled: true,
            focus_until: Some(1000),
            ..settings()
        };
        assert!(focus_active(&s, 999));
        assert!(!focus_active(&s, 1000));
        assert!(decide(&s, 999, false, &msg()).is_none());
        assert!(decide(&s, 1000, false, &msg()).is_some());
        let off = Settings { focus_enabled: false, ..s };
        assert!(!focus_active(&off, 0));
    }

    #[test]
    fn rooms_in_focus() {
        let s = Settings {
            focus_enabled: true,
            focus_folders: vec!["Work".into()],
            ..settings()
        };
        assert!(room_in_focus(&s, Some("Work"), false, None));
        assert!(!room_in_focus(&s, Some("Home"), false, None));
        assert!(room_in_focus(&s, None, true, Some("boss")));
        assert!(!room_in_focus(&s, None, false, Some("boss")));
        assert!(!room_in_focus(&s, None, true, Some("other")));
        assert!(!room_in_focus(&s, None, true, None));
    }

    #[test]
    fn sound_text_is_parsed_and_checked() {
        assert_eq!(Sound::parse("none"), Sound::Silent);
        assert_eq!(Sound::parse("system:Glass"), Sound::System("Glass".into()));
        assert_eq!(Sound::parse("builtin:chime"), Sound::Builtin("chime".into()));
        assert_eq!(Sound::parse("default"), Sound::Default);
        assert_eq!(Sound::parse("system:../../etc/passwd"), Sound::Default);
        assert_eq!(Sound::parse("system:"), Sound::Default);
        assert_eq!(Sound::parse("bogus"), Sound::Default);
    }

    #[test]
    fn space_sound_comes_from_the_settings() {
        let s = Settings {
            space_sounds: [("r1".to_string(), "system:Pop".to_string())].into(),
            ..Settings::default()
        };
        assert_eq!(sound_for(&s, "r1"), Sound::System("Pop".into()));
        assert_eq!(sound_for(&s, "r2"), Sound::Default);
        let d = decide(&s, 0, false, &msg()).unwrap();
        assert_eq!(d.sound, Sound::System("Pop".into()));
    }
}
