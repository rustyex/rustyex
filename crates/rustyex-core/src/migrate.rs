//! Moves data from the old name rustex to the name rustyex.
//!
//! The functions here run once at start, before anything opens a file. A folder moves only when
//! the old one exists and the new one does not. When both exist, nothing happens.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, Once, OnceLock};

/// The result of one folder move.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome {
    /// The old folder became the new folder.
    Renamed,
    /// There is no old folder.
    NoOld,
    /// The new folder exists. Both stay as they are.
    NewExists,
    /// The rename failed. The message says why.
    Failed(String),
}

/// Renames `old` to `new` when `old` exists and `new` does not.
pub fn migrate_dir(old: &Path, new: &Path) -> Outcome {
    if std::fs::symlink_metadata(new).is_ok() {
        return Outcome::NewExists;
    }
    if std::fs::symlink_metadata(old).is_err() {
        return Outcome::NoOld;
    }
    match std::fs::rename(old, new) {
        Ok(()) => Outcome::Renamed,
        Err(e) => Outcome::Failed(e.to_string()),
    }
}

/// Pairs of (old folder, new folder) below `home` on macOS.
///
/// - Application Support/rustex has settings.toml.
/// - Application Support/rustex-dev has the files of debug builds for the token and the secret.
/// - Application Support/dev.rustex.app has the cache database, models, transcripts and outbox.
/// - Caches/dev.rustex.app has the file previews.
/// - WebKit/dev.rustex.app has the local storage of the web view.
/// - Logs/rustex has ui.log.
pub fn legacy_folders(home: &Path) -> Vec<(PathBuf, PathBuf)> {
    let lib = home.join("Library");
    let pairs = [
        ("Application Support", "rustex", "rustyex"),
        ("Application Support", "rustex-dev", "rustyex-dev"),
        ("Application Support", "dev.rustex.app", "dev.rustyex.app"),
        ("Caches", "dev.rustex.app", "dev.rustyex.app"),
        ("WebKit", "dev.rustex.app", "dev.rustyex.app"),
        ("Logs", "rustex", "rustyex"),
    ];
    pairs
        .iter()
        .map(|(base, old, new)| (lib.join(base).join(old), lib.join(base).join(new)))
        .collect()
}

/// Moves the folders of the old name below `home`. Logs what happened. Returns the outcomes.
pub fn migrate_folders(home: &Path) -> Vec<(PathBuf, Outcome)> {
    legacy_folders(home)
        .into_iter()
        .map(|(old, new)| {
            let outcome = migrate_dir(&old, &new);
            match &outcome {
                Outcome::Renamed => {
                    tracing::info!("moved {} to {}", old.display(), new.display())
                }
                Outcome::NewExists if old.exists() => tracing::warn!(
                    "both {} and {} exist, left them as they are",
                    old.display(),
                    new.display()
                ),
                Outcome::Failed(e) => tracing::warn!(
                    "could not move {} to {}: {e}",
                    old.display(),
                    new.display()
                ),
                Outcome::NewExists | Outcome::NoOld => {}
            }
            (old, outcome)
        })
        .collect()
}

/// Moves the folders of the user once per process. Call it before anything opens a file.
pub fn migrate_data_folders() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        #[cfg(target_os = "macos")]
        if let Some(home) = dirs::home_dir() {
            migrate_folders(&home);
        }
    });
}

/// The old name of an env var. RUSTYEX_TOKEN becomes RUSTEX_TOKEN.
fn legacy_env_name(name: &str) -> Option<String> {
    name.strip_prefix("RUSTYEX_").map(|rest| format!("RUSTEX_{rest}"))
}

/// Reads an env var. When `name` is not set, reads the old name and warns once per variable.
pub fn env_var(name: &str) -> Option<String> {
    if let Ok(v) = std::env::var(name) {
        return Some(v);
    }
    let old = legacy_env_name(name)?;
    let v = std::env::var(&old).ok()?;
    static WARNED: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    let first = WARNED
        .get_or_init(Default::default)
        .lock()
        .map(|mut set| set.insert(old.clone()))
        .unwrap_or(false);
    if first {
        tracing::warn!("the env var {old} is deprecated, use {name}");
    }
    Some(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("rustyex-migrate-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn renames_when_only_the_old_folder_exists() {
        let root = scratch("rename");
        let (old, new) = (root.join("rustex"), root.join("rustyex"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("f"), "x").unwrap();
        assert_eq!(migrate_dir(&old, &new), Outcome::Renamed);
        assert!(!old.exists());
        assert_eq!(std::fs::read_to_string(new.join("f")).unwrap(), "x");
        assert_eq!(migrate_dir(&old, &new), Outcome::NewExists);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn does_nothing_when_both_exist() {
        let root = scratch("both");
        let (old, new) = (root.join("rustex"), root.join("rustyex"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::create_dir_all(&new).unwrap();
        assert_eq!(migrate_dir(&old, &new), Outcome::NewExists);
        assert!(old.exists() && new.exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn does_nothing_without_an_old_folder() {
        let root = scratch("none");
        assert_eq!(
            migrate_dir(&root.join("rustex"), &root.join("rustyex")),
            Outcome::NoOld
        );
        assert!(!root.join("rustyex").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn migrates_every_known_folder() {
        let home = scratch("home");
        let pairs = legacy_folders(&home);
        assert_eq!(pairs.len(), 6);
        for (old, _) in &pairs {
            std::fs::create_dir_all(old).unwrap();
        }
        let results = migrate_folders(&home);
        assert!(results.iter().all(|(_, o)| *o == Outcome::Renamed));
        for (old, new) in &pairs {
            assert!(!old.exists() && new.exists());
        }
        std::fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn maps_env_names() {
        assert_eq!(legacy_env_name("RUSTYEX_TOKEN").as_deref(), Some("RUSTEX_TOKEN"));
        assert_eq!(legacy_env_name("HOME"), None);
    }

    #[test]
    fn env_var_falls_back_to_the_old_name() {
        // Unique names keep parallel tests apart.
        let old = "RUSTEX_MIGRATE_TEST_A";
        let new = "RUSTYEX_MIGRATE_TEST_A";
        unsafe { std::env::set_var(old, "old") };
        assert_eq!(env_var(new).as_deref(), Some("old"));
        unsafe { std::env::set_var(new, "new") };
        assert_eq!(env_var(new).as_deref(), Some("new"));
        unsafe {
            std::env::remove_var(old);
            std::env::remove_var(new);
        }
        assert_eq!(env_var(new), None);
    }
}
