//! Credentials.
//!
//! The stored value is either a plain personal access token or a JSON object with the OAuth
//! tokens and their expiry times. Plain values stay readable, so old logins keep working.
//!
//! Release builds store the token in the OS keychain.
//! Debug builds store it in a file that only the user can read. Each debug build has a new
//! ad hoc code signature, so macOS asks again for keychain access after every rebuild.
//! The env var RUSTYEX_TOKEN overrides both, for development.

use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};

pub const KEYRING_SERVICE: &str = "rustyex";
pub const TOKEN_ENV: &str = "RUSTYEX_TOKEN";
/// The keychain service of releases before the rename.
#[cfg(not(debug_assertions))]
const LEGACY_KEYRING_SERVICE: &str = "rustex";

#[cfg(not(debug_assertions))]
const KEYRING_USER: &str = "token";

/// Token and expiry times. Times are Unix seconds. A personal access token has no refresh token.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct Credentials {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: Option<i64>,
    pub refresh_expires_at: Option<i64>,
}

// Debug never shows the tokens.
impl std::fmt::Debug for Credentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Credentials")
            .field("oauth", &self.is_oauth())
            .field("expires_at", &self.expires_at)
            .field("refresh_expires_at", &self.refresh_expires_at)
            .finish_non_exhaustive()
    }
}

impl Credentials {
    pub fn personal(token: impl Into<String>) -> Self {
        Self {
            access_token: token.into(),
            refresh_token: None,
            expires_at: None,
            refresh_expires_at: None,
        }
    }

    pub fn is_oauth(&self) -> bool {
        self.refresh_token.is_some()
    }

    /// True when the access token ends within `margin_secs` of `now`.
    pub fn needs_refresh(&self, now: i64, margin_secs: i64) -> bool {
        self.is_oauth() && self.expires_at.is_some_and(|t| t - margin_secs <= now)
    }

    /// True when the refresh token has ended. The user must log in again.
    pub fn refresh_ended(&self, now: i64) -> bool {
        self.refresh_expires_at.is_some_and(|t| t <= now)
    }
}

/// What the UI shows about the login. `kind` is "pat" or "oauth".
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub kind: String,
    pub expires_at: Option<i64>,
}

impl From<&Credentials> for AuthStatus {
    fn from(c: &Credentials) -> Self {
        Self {
            kind: if c.is_oauth() { "oauth" } else { "pat" }.into(),
            expires_at: c.expires_at,
        }
    }
}

fn parse(raw: &str) -> Credentials {
    let raw = raw.trim();
    if raw.starts_with('{')
        && let Ok(c) = serde_json::from_str::<Credentials>(raw)
    {
        return c;
    }
    Credentials::personal(raw)
}

/// Reads RUSTYEX_TOKEN first, then the store of this build type.
pub fn load_credentials() -> Result<Option<Credentials>> {
    if let Some(v) = crate::migrate::env_var(TOKEN_ENV) {
        let v = v.trim();
        if !v.is_empty() {
            return Ok(Some(Credentials::personal(v)));
        }
    }
    Ok(store::load()?.map(|raw| parse(&raw)))
}

/// Stores a personal access token as plain text and OAuth credentials as JSON.
pub fn save_credentials(creds: &Credentials) -> Result<()> {
    if creds.is_oauth() {
        let json = serde_json::to_string(creds).map_err(|e| Error::Keyring(e.to_string()))?;
        store::save(&json)
    } else {
        store::save(&creds.access_token)
    }
}

/// Key of the OAuth client secret in the store. The token uses the key "token".
const SECRET_KEY: &str = "oauth-client-secret";

/// The client secret of the user's own Webex integration, from the store of this build type.
pub fn load_client_secret() -> Result<Option<String>> {
    store::load_named(SECRET_KEY)
}

/// Stores the client secret of the user's own Webex integration.
pub fn save_client_secret(secret: &str) -> Result<()> {
    store::save_named(SECRET_KEY, secret.trim())
}

pub fn clear_client_secret() -> Result<()> {
    store::clear_named(SECRET_KEY)
}

/// Key of the MCP server token in the store.
const MCP_TOKEN_KEY: &str = "mcp-token";

/// The bearer token of the MCP server, from the store of this build type.
pub fn load_mcp_token() -> Result<Option<String>> {
    store::load_named(MCP_TOKEN_KEY)
}

/// Stores the bearer token of the MCP server.
pub fn save_mcp_token(token: &str) -> Result<()> {
    store::save_named(MCP_TOKEN_KEY, token.trim())
}

pub fn clear_mcp_token() -> Result<()> {
    store::clear_named(MCP_TOKEN_KEY)
}

/// The access token only. Reads RUSTYEX_TOKEN first, then the store of this build type.
pub fn load_token() -> Result<Option<String>> {
    Ok(load_credentials()?.map(|c| c.access_token))
}

pub fn save_token(token: &str) -> Result<()> {
    store::save(token)
}

pub fn clear_token() -> Result<()> {
    store::clear()
}

/// The hint for a secret store that does not answer. Linux needs a Secret Service daemon.
const LINUX_STORE_HINT: &str =
    "Start a Secret Service such as GNOME Keyring or KWallet, or log in with an access token.";

/// Adds the Linux hint to an error of the secret store when the store itself failed.
#[cfg_attr(debug_assertions, allow(dead_code))]
fn store_error_text(message: String, store_failed: bool) -> String {
    if cfg!(all(unix, not(target_os = "macos"))) && store_failed {
        format!("{message}. {LINUX_STORE_HINT}")
    } else {
        message
    }
}

#[cfg(not(debug_assertions))]
mod store {
    use super::*;

    /// Maps a keyring error. A missing or locked store gets a hint on Linux.
    fn store_error(e: keyring::Error) -> Error {
        let failed = matches!(
            e,
            keyring::Error::PlatformFailure(_) | keyring::Error::NoStorageAccess(_)
        );
        Error::Keyring(store_error_text(e.to_string(), failed))
    }

    fn entry(name: &str) -> Result<keyring::Entry> {
        keyring::Entry::new(KEYRING_SERVICE, name).map_err(store_error)
    }

    pub fn load() -> Result<Option<String>> {
        load_named(KEYRING_USER)
    }

    pub fn save(token: &str) -> Result<()> {
        save_named(KEYRING_USER, token)
    }

    pub fn clear() -> Result<()> {
        clear_named(KEYRING_USER)
    }

    fn read(entry: &keyring::Entry) -> Result<Option<String>> {
        match entry.get_password() {
            Ok(t) if !t.trim().is_empty() => Ok(Some(t)),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(store_error(e)),
        }
    }

    /// Reads the entry of the new service. When it is missing, reads the entry of the old
    /// service, writes it to the new service and deletes the old entry.
    pub fn load_named(name: &str) -> Result<Option<String>> {
        if let Some(v) = read(&entry(name)?)? {
            return Ok(Some(v));
        }
        let old = keyring::Entry::new(LEGACY_KEYRING_SERVICE, name).map_err(store_error)?;
        let Some(v) = read(&old)? else {
            return Ok(None);
        };
        match entry(name)?.set_password(&v) {
            Ok(()) => {
                if let Err(e) = old.delete_credential() {
                    tracing::warn!("could not delete the old keychain entry {name}: {e}");
                }
                tracing::info!("moved the keychain entry {name} to the service {KEYRING_SERVICE}");
            }
            Err(e) => tracing::warn!("could not copy the keychain entry {name}: {e}"),
        }
        Ok(Some(v))
    }

    pub fn save_named(name: &str, value: &str) -> Result<()> {
        entry(name)?
            .set_password(value)
            .map_err(store_error)
    }

    pub fn clear_named(name: &str) -> Result<()> {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(store_error(e)),
        }
    }
}

#[cfg(debug_assertions)]
mod store {
    use super::*;
    use std::path::PathBuf;
    // Release builds use keyring. This keeps the dependency used in debug builds too.
    use keyring as _;

    /// rustyex-dev/token in the data dir. On macOS that is ~/Library/Application Support.
    /// On Linux it is ~/.local/share and on Windows %APPDATA%.
    fn path(name: &str) -> Result<PathBuf> {
        let dir = dirs::data_dir()
            .ok_or_else(|| Error::Keyring("no data dir".into()))?
            .join("rustyex-dev");
        Ok(dir.join(name))
    }

    pub fn load() -> Result<Option<String>> {
        load_named("token")
    }

    pub fn save(token: &str) -> Result<()> {
        save_named("token", token)
    }

    pub fn clear() -> Result<()> {
        clear_named("token")
    }

    pub fn load_named(name: &str) -> Result<Option<String>> {
        match std::fs::read_to_string(path(name)?) {
            Ok(t) if !t.trim().is_empty() => Ok(Some(t.trim().to_string())),
            Ok(_) => Ok(None),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn save_named(name: &str, token: &str) -> Result<()> {
        let p = path(name)?;
        if let Some(dir) = p.parent() {
            std::fs::create_dir_all(dir)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
            }
        }
        #[cfg(unix)]
        {
            use std::io::Write;
            use std::os::unix::fs::OpenOptionsExt;
            let mut f = std::fs::OpenOptions::new()
                .create(true)
                .truncate(true)
                .write(true)
                .mode(0o600)
                .open(&p)?;
            f.write_all(token.as_bytes())?;
        }
        #[cfg(not(unix))]
        std::fs::write(&p, token)?;
        Ok(())
    }

    pub fn clear_named(name: &str) -> Result<()> {
        match std::fs::remove_file(path(name)?) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn store_hint_only_on_linux_and_only_for_store_failures() {
        let linux = cfg!(all(unix, not(target_os = "macos")));
        let failed = store_error_text("no service".into(), true);
        assert_eq!(failed.contains("GNOME Keyring"), linux);
        assert_eq!(store_error_text("bad".into(), false), "bad");
    }

    fn oauth() -> Credentials {
        Credentials {
            access_token: "a".into(),
            refresh_token: Some("r".into()),
            expires_at: Some(1000),
            refresh_expires_at: Some(5000),
        }
    }

    #[test]
    fn plain_value_is_a_personal_token() {
        let c = parse(" abc123 \n");
        assert_eq!(c, Credentials::personal("abc123"));
        assert!(!c.is_oauth());
        assert!(!c.needs_refresh(i64::MAX, 0));
    }

    #[test]
    fn json_value_is_oauth() {
        let json = serde_json::to_string(&oauth()).unwrap();
        assert_eq!(parse(&json), oauth());
    }

    #[test]
    fn expiry_checks() {
        let c = oauth();
        assert!(!c.needs_refresh(600, 300));
        assert!(c.needs_refresh(700, 300));
        assert!(!c.refresh_ended(4999));
        assert!(c.refresh_ended(5000));
    }

    #[test]
    fn debug_hides_tokens() {
        let mut c = oauth();
        c.access_token = "secret-access".into();
        c.refresh_token = Some("secret-refresh".into());
        let s = format!("{c:?}");
        assert!(!s.contains("secret"));
    }

    #[test]
    fn status_kind() {
        assert_eq!(AuthStatus::from(&oauth()).kind, "oauth");
        assert_eq!(AuthStatus::from(&Credentials::personal("x")).kind, "pat");
    }
}
