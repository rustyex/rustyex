//! The bearer token of the MCP server.
//!
//! The app keeps the token in the credential store. The tests use a store in memory.

use std::sync::{Arc, Mutex};

/// Where the token lives between runs.
pub trait TokenStore: Send + Sync {
    fn load(&self) -> Result<Option<String>, String>;
    fn save(&self, token: &str) -> Result<(), String>;
}

/// A store in memory. The tests use it. It never touches the keychain or a file.
#[derive(Default)]
pub struct MemoryTokenStore {
    value: Mutex<Option<String>>,
    /// Counts the calls of `save`.
    saves: Mutex<u32>,
}

impl MemoryTokenStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn saves(&self) -> u32 {
        *self.saves.lock().unwrap()
    }
}

impl TokenStore for MemoryTokenStore {
    fn load(&self) -> Result<Option<String>, String> {
        Ok(self.value.lock().unwrap().clone())
    }

    fn save(&self, token: &str) -> Result<(), String> {
        *self.value.lock().unwrap() = Some(token.to_string());
        *self.saves.lock().unwrap() += 1;
        Ok(())
    }
}

/// A new random token. It has 256 bits and starts with "rxmcp_".
pub fn generate_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| format!("no random numbers: {e}"))?;
    let mut out = String::from("rxmcp_");
    for b in bytes {
        out.push_str(&format!("{b:02x}"));
    }
    Ok(out)
}

/// Compares two strings in time that does not depend on where they differ.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let mut diff = (a.len() ^ b.len()) as u8;
    for i in 0..a.len().max(b.len()) {
        diff |= a.get(i).copied().unwrap_or(0) ^ b.get(i).copied().unwrap_or(0);
    }
    diff == 0
}

/// The token in an "Authorization: Bearer ..." header value.
pub fn bearer_of(header: &str) -> Option<&str> {
    let header = header.trim();
    let (scheme, rest) = header.split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let token = rest.trim();
    (!token.is_empty()).then_some(token)
}

/// Creates, caches and checks the token.
pub struct TokenManager {
    store: Arc<dyn TokenStore>,
    cache: Mutex<Option<String>>,
}

impl TokenManager {
    pub fn new(store: Arc<dyn TokenStore>) -> Self {
        Self {
            store,
            cache: Mutex::new(None),
        }
    }

    /// The token. Creates and stores one on first use.
    pub fn get_or_create(&self) -> Result<String, String> {
        if let Some(t) = self.cache.lock().unwrap().clone() {
            return Ok(t);
        }
        let token = match self.store.load()? {
            Some(t) if !t.trim().is_empty() => t.trim().to_string(),
            _ => {
                let t = generate_token()?;
                self.store.save(&t)?;
                t
            }
        };
        *self.cache.lock().unwrap() = Some(token.clone());
        Ok(token)
    }

    /// Replaces the token. The old one stops working at once.
    pub fn regenerate(&self) -> Result<String, String> {
        let token = generate_token()?;
        self.store.save(&token)?;
        *self.cache.lock().unwrap() = Some(token.clone());
        Ok(token)
    }

    /// True when `candidate` is the current token. Never creates a token.
    pub fn verify(&self, candidate: &str) -> bool {
        let current = match self.cache.lock().unwrap().clone() {
            Some(t) => Some(t),
            None => self.store.load().ok().flatten().map(|t| t.trim().to_string()),
        };
        match current {
            Some(t) if !t.is_empty() => constant_time_eq(&t, candidate),
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manager() -> (Arc<MemoryTokenStore>, TokenManager) {
        let store = Arc::new(MemoryTokenStore::new());
        (store.clone(), TokenManager::new(store))
    }

    #[test]
    fn tokens_are_long_and_different() {
        let a = generate_token().unwrap();
        let b = generate_token().unwrap();
        assert_ne!(a, b);
        assert_eq!(a.len(), 6 + 64);
        assert!(a.starts_with("rxmcp_"));
    }

    #[test]
    fn first_use_creates_and_stores_one_token() {
        let (store, m) = manager();
        let t = m.get_or_create().unwrap();
        assert_eq!(m.get_or_create().unwrap(), t);
        assert_eq!(store.load().unwrap().as_deref(), Some(t.as_str()));
        assert_eq!(store.saves(), 1);
    }

    #[test]
    fn a_stored_token_is_reused() {
        let (store, m) = manager();
        store.save("rxmcp_old").unwrap();
        assert_eq!(m.get_or_create().unwrap(), "rxmcp_old");
        assert_eq!(store.saves(), 1);
    }

    #[test]
    fn verify_never_creates_a_token() {
        let (store, m) = manager();
        assert!(!m.verify("anything"));
        assert!(!m.verify(""));
        assert_eq!(store.saves(), 0);
    }

    #[test]
    fn verify_accepts_only_the_current_token() {
        let (_s, m) = manager();
        let t = m.get_or_create().unwrap();
        assert!(m.verify(&t));
        assert!(!m.verify("rxmcp_wrong"));
        assert!(!m.verify(&t[..t.len() - 1]));
        assert!(!m.verify(&format!("{t}x")));
        let new = m.regenerate().unwrap();
        assert!(!m.verify(&t));
        assert!(m.verify(&new));
    }

    #[test]
    fn bearer_header_parsing() {
        assert_eq!(bearer_of("Bearer abc"), Some("abc"));
        assert_eq!(bearer_of("bearer  abc "), Some("abc"));
        assert_eq!(bearer_of("Basic abc"), None);
        assert_eq!(bearer_of("Bearer"), None);
        assert_eq!(bearer_of("Bearer "), None);
        assert_eq!(bearer_of(""), None);
    }

    #[test]
    fn constant_time_eq_matches_equality() {
        assert!(constant_time_eq("abc", "abc"));
        assert!(!constant_time_eq("abc", "abd"));
        assert!(!constant_time_eq("abc", "ab"));
        assert!(constant_time_eq("", ""));
    }
}
