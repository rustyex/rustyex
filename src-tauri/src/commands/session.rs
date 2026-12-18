//! Session commands: login, logout, token and the current user.

use super::{CmdResult, engine, err, open_store};
use crate::notify::{notify, set_badge, update_badge};
use crate::state::AppState;
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rustyex_core::auth::{self, AuthStatus, Credentials};
use rustyex_core::settings::Settings;
use rustyex_core::{CoreEvent, Engine, MeView};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use webex_api::WebexClient;

/// Creates the engine, forwards core events to the window, runs the initial sync
/// in the background and starts the live event loop.
pub(crate) async fn start(
    app: &AppHandle,
    state: &State<'_, AppState>,
    token: String,
) -> CmdResult<Arc<Engine>> {
    let store = open_store(app, state).await?;
    let engine = Arc::new(Engine::new(WebexClient::new(token), store));

    let mut rx = engine.subscribe();
    let handle = app.clone();
    let side_store = engine.store.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            match rx.recv().await {
                Ok(ev) => {
                    match &ev {
                        CoreEvent::MessageAdded { message } => {
                            notify(&handle, &side_store, message)
                        }
                        CoreEvent::RoomsChanged => update_badge(&handle, &side_store),
                        _ => {}
                    }
                    let _ = handle.emit("core-event", ev);
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                    update_badge(&handle, &side_store);
                    let _ = handle.emit("core-event", CoreEvent::RoomsChanged);
                }
                Err(_) => break,
            }
        }
    });

    let sync_engine = engine.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = sync_engine.initial_sync().await {
            let _ = sync_engine.events.send(CoreEvent::SyncError {
                error: e.to_string(),
            });
        }
    });

    if let Some(old) = state
        .refresher
        .write()
        .await
        .replace(spawn_refresher(engine.clone()))
    {
        old.abort();
    }

    let live = engine.spawn_live();
    if let Some(old) = state.live.write().await.replace(live) {
        old.abort();
    }
    *state.engine.write().await = Some(engine.clone());
    Ok(engine)
}

/// "loggedOut" or "loggedIn". Tries the stored token on first call.
#[tauri::command]
pub async fn session_status(app: AppHandle, state: State<'_, AppState>) -> CmdResult<String> {
    if state.engine.read().await.is_some() {
        return Ok("loggedIn".into());
    }
    let Some(creds) = auth::load_credentials().map_err(err)? else {
        return Ok("loggedOut".into());
    };
    match ensure_fresh(creds, None).await {
        Ok(creds) => {
            start(&app, &state, creds.access_token).await?;
            Ok("loggedIn".into())
        }
        Err(RefreshError::Ended) => {
            // The cache stays. The user logs in again.
            let _ = auth::clear_token();
            Ok("loggedOut".into())
        }
        Err(RefreshError::Other(e)) => Err(e),
    }
}

/// Validates the token with GET /people/me, stores it, starts sync and live events.
#[tauri::command]
pub async fn login_with_token(
    app: AppHandle,
    state: State<'_, AppState>,
    token: String,
) -> CmdResult<MeView> {
    finish_login(&app, &state, Credentials::personal(token.trim())).await
}

/// Checks the token with GET /people/me, stores it and starts the engine.
async fn finish_login(
    app: &AppHandle,
    state: &State<'_, AppState>,
    creds: Credentials,
) -> CmdResult<MeView> {
    let me = WebexClient::new(creds.access_token.clone())
        .me()
        .await
        .map_err(err)?;
    auth::save_credentials(&creds).map_err(err)?;
    let engine = start(app, state, creds.access_token).await?;
    engine.store.set_me(&me).map_err(err)?;
    Ok(MeView {
        id: me.id,
        display_name: me.display_name,
        email: me.emails.into_iter().next(),
        avatar: me.avatar,
    })
}

/// Opens the Webex login in the browser and waits for the redirect. The wait ends after
/// 5 minutes or when `cancel_login` runs.
#[tauri::command]
pub async fn login_oauth(app: AppHandle, state: State<'_, AppState>) -> CmdResult<MeView> {
    let settings = Settings::load().map_err(err)?;
    let scope = login_scopes(&settings.oauth_optional_scopes);
    let client_id = settings
        .oauth_client_id
        .filter(|id| !id.trim().is_empty())
        .ok_or("No OAuth client id is set. Register an integration at developer.webex.com and enter its client id in the settings.")?;
    let client_id = client_id.trim().to_string();

    let (cancel_tx, cancel_rx) = tokio::sync::oneshot::channel();
    *CANCEL.lock().unwrap() = Some(cancel_tx);
    let result = run_oauth(&app, &client_id, &scope, cancel_rx).await;
    CANCEL.lock().unwrap().take();

    finish_login(&app, &state, result?).await
}

/// Ends a running `login_oauth`. Does nothing when no login runs.
#[tauri::command]
pub async fn cancel_login() -> CmdResult<()> {
    if let Some(tx) = CANCEL.lock().unwrap().take() {
        let _ = tx.send(());
    }
    Ok(())
}

/// The kind of login and the end of the access token.
#[tauri::command]
pub async fn auth_status() -> CmdResult<AuthStatus> {
    match auth::load_credentials().map_err(err)? {
        Some(c) => Ok(AuthStatus::from(&c)),
        None => Err("not logged in".into()),
    }
}

#[tauri::command]
pub async fn logout(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    set_badge(&app, 0);
    // Spotlight must not keep the names of spaces and people after the logout.
    crate::spotlight::clear();
    if let Some(live) = state.live.write().await.take() {
        live.abort();
    }
    if let Some(task) = state.refresher.write().await.take() {
        task.abort();
    }
    // Delete the device at Webex while the token is still valid. App exit does not delete it.
    let engine = state.engine.write().await.take();
    if let Some(engine) = engine
        && let Err(e) = engine.unregister_device().await
    {
        tracing::warn!("could not delete the Webex device: {e}");
    }
    auth::clear_token().map_err(err)
}

/// The current access token, for the call SDK in the webview. Never log it.
/// An OAuth token is refreshed first when it ends soon.
#[tauri::command]
pub async fn access_token(state: State<'_, AppState>) -> CmdResult<String> {
    let engine = engine(&state).await?;
    match auth::load_credentials().map_err(err)? {
        Some(c) if c.is_oauth() => match ensure_fresh(c, Some(&engine.client)).await {
            Ok(c) => Ok(c.access_token),
            Err(RefreshError::Ended) => Err(SESSION_ENDED.into()),
            Err(RefreshError::Other(e)) => Err(e),
        },
        _ => Ok(engine.client.token()),
    }
}

#[tauri::command]
pub async fn me(state: State<'_, AppState>) -> CmdResult<Option<MeView>> {
    engine(&state).await?.store.me().map_err(err)
}

// ---------- OAuth ----------

const AUTHORIZE_URL: &str = "https://webexapis.com/v1/authorize";
const TOKEN_URL: &str = "https://webexapis.com/v1/access_token";
/// The ports that the user registers as redirect URIs, in the order rustyex tries them.
const PORTS: [u16; 3] = [47821, 47822, 47823];
// spark:all covers reading people. The integration form greys out spark:people_read when spark:all is on,
// and Webex rejects a login that asks for a scope the integration lacks.
const SCOPES: &str = "spark:all spark:kms meeting:schedules_read meeting:schedules_write meeting:preferences_read meeting:recordings_read";
/// Scopes that the login asks for only when the user turns them on. A scope that the integration
/// lacks makes Webex reject the whole login, so none of these is in the default list.
const OPTIONAL_SCOPES: [&str; 2] = ["meeting:transcripts_read", "meeting:summaries_read"];

/// The scope string of the login. Unknown names are dropped and each scope appears once.
fn login_scopes(optional: &[String]) -> String {
    let mut out = SCOPES.to_string();
    for s in OPTIONAL_SCOPES {
        if optional.iter().any(|o| o == s) {
            out.push(' ');
            out.push_str(s);
        }
    }
    out
}
const LOGIN_TIMEOUT: Duration = Duration::from_secs(300);
/// Refresh when the access token ends within this time.
const REFRESH_MARGIN_SECS: i64 = 300;
const SESSION_ENDED: &str = "The Webex session ended. Log in again.";

/// Sender that ends a running login.
static CANCEL: Mutex<Option<tokio::sync::oneshot::Sender<()>>> = Mutex::new(None);
/// One refresh at a time. A refresh token works once.
static REFRESH_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

enum RefreshError {
    /// Webex rejected the refresh token, or it ended.
    Ended,
    Other(String),
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<i64>,
    refresh_token_expires_in: Option<i64>,
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

impl TokenResponse {
    /// `old` is the credential set that a refresh replaces. The response may leave out the refresh token.
    fn into_credentials(self, old: Option<&Credentials>) -> Credentials {
        let t = now();
        Credentials {
            access_token: self.access_token,
            refresh_token: self
                .refresh_token
                .or_else(|| old.and_then(|o| o.refresh_token.clone())),
            expires_at: self.expires_in.map(|s| t + s),
            refresh_expires_at: self
                .refresh_token_expires_in
                .map(|s| t + s)
                .or_else(|| old.and_then(|o| o.refresh_expires_at)),
        }
    }
}

fn random_b64(bytes: usize) -> CmdResult<String> {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).map_err(|e| format!("no random numbers: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

fn pkce_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn authorize_url(
    client_id: &str,
    redirect_uri: &str,
    challenge: &str,
    state: &str,
    scope: &str,
) -> String {
    let mut url = reqwest::Url::parse(AUTHORIZE_URL).expect("constant url");
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", redirect_uri)
        .append_pair("scope", scope)
        .append_pair("state", state)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256");
    url.into()
}

/// The client secret, when the user has one. A refresh may need it.
/// RUSTYEX_OAUTH_SECRET wins over the credential store. An old secret in settings.toml moves to
/// the store first.
fn client_secret() -> Option<String> {
    let clean = |s: String| Some(s.trim().to_string()).filter(|s| !s.is_empty());
    if let Some(s) = rustyex_core::migrate::env_var("RUSTYEX_OAUTH_SECRET").and_then(clean) {
        return Some(s);
    }
    if let Ok(mut s) = Settings::load()
        && super::settings::migrate_secret(&mut s).unwrap_or(false)
    {
        let _ = s.save();
    }
    rustyex_core::auth::load_client_secret().ok().flatten().and_then(clean)
}

async fn post_token(
    token_url: &str,
    form: &[(&str, &str)],
) -> Result<TokenResponse, (u16, String)> {
    let resp = reqwest::Client::new()
        .post(token_url)
        .form(form)
        .send()
        .await
        .map_err(|e| (0, format!("Could not reach Webex: {}", e.without_url())))?;
    let status = resp.status().as_u16();
    tracing::debug!("token endpoint answered with HTTP {status}");
    if !(200..300).contains(&status) {
        // Only the error fields of the body are read. The full body can hold request values.
        let reason = resp
            .json::<serde_json::Value>()
            .await
            .ok()
            .and_then(|v| {
                ["error_description", "message", "error"]
                    .iter()
                    .find_map(|k| v.get(*k).and_then(|x| x.as_str()).map(str::to_string))
            })
            .map(|r| r.chars().take(200).collect::<String>());
        if let Some(r) = &reason {
            tracing::warn!("token endpoint refused, HTTP {status}: {r}");
        }
        return Err((
            status,
            match reason {
                Some(r) => format!("Webex rejected the login (HTTP {status}). {r}"),
                None => format!("Webex rejected the login (HTTP {status})."),
            },
        ));
    }
    resp.json::<TokenResponse>().await.map_err(|_| {
        (
            status,
            "Webex sent an answer that rustyex cannot read.".into(),
        )
    })
}

async fn exchange_code(
    token_url: &str,
    client_id: &str,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> CmdResult<Credentials> {
    let secret = client_secret();
    let mut form = vec![
        ("grant_type", "authorization_code"),
        ("client_id", client_id),
        ("code", code),
        ("redirect_uri", redirect_uri),
        ("code_verifier", verifier),
    ];
    if let Some(s) = secret.as_deref() {
        form.push(("client_secret", s));
    }
    post_token(token_url, &form)
        .await
        .map(|t| t.into_credentials(None))
        .map_err(|(_, m)| m)
}

async fn refresh_credentials(
    token_url: &str,
    client_id: &str,
    old: &Credentials,
) -> Result<Credentials, RefreshError> {
    let Some(refresh) = old.refresh_token.as_deref() else {
        return Err(RefreshError::Other("no refresh token".into()));
    };
    let secret = client_secret();
    let mut form = vec![
        ("grant_type", "refresh_token"),
        ("client_id", client_id),
        ("refresh_token", refresh),
    ];
    if let Some(s) = secret.as_deref() {
        form.push(("client_secret", s));
    }
    match post_token(token_url, &form).await {
        Ok(t) => Ok(t.into_credentials(Some(old))),
        Err((400 | 401, _)) => Err(RefreshError::Ended),
        Err((_, m)) => Err(RefreshError::Other(m)),
    }
}

/// How often the background task checks the expiry time.
const REFRESH_CHECK: Duration = Duration::from_secs(60);

/// The UI gets a warning after this many failed refreshes in a row.
const WARN_AFTER_FAILURES: u32 = 3;

/// True when a failed refresh deserves a banner. The access token is already out of date, or the
/// refresh failed several times in a row. A single network drop stays silent.
fn should_warn(failures: u32, expires_at: Option<i64>, now: i64) -> bool {
    failures >= WARN_AFTER_FAILURES || expires_at.is_some_and(|t| t <= now)
}

/// Refreshes an OAuth token in the background before it ends. The new token reaches the REST
/// client and the Mercury socket through the shared client. The UI gets "tokenRefreshed" so that
/// it can update the call SDK. When the refresh token ends the UI gets "sessionEnded".
fn spawn_refresher(engine: Arc<Engine>) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut failures: u32 = 0;
        let mut warned = false;
        loop {
            tokio::time::sleep(REFRESH_CHECK).await;
            let Ok(Some(creds)) = auth::load_credentials() else {
                continue;
            };
            if !creds.is_oauth() || !creds.needs_refresh(now(), REFRESH_MARGIN_SECS) {
                continue;
            }
            let creds_expiry = creds.expires_at;
            match ensure_fresh(creds, Some(&engine.client)).await {
                Ok(_) => {
                    failures = 0;
                    warned = false;
                    let _ = engine.events.send(CoreEvent::TokenRefreshed);
                }
                Err(RefreshError::Ended) => {
                    let _ = engine.events.send(CoreEvent::SessionEnded);
                    return;
                }
                Err(RefreshError::Other(e)) => {
                    tracing::warn!("token refresh failed: {e}");
                    failures += 1;
                    if !warned && should_warn(failures, creds_expiry, now()) {
                        warned = true;
                        let _ = engine.events.send(CoreEvent::RefreshFailed);
                    }
                }
            }
        }
    })
}

/// Returns credentials with a token that stays valid for a while. Refreshes and stores them when needed.
/// With `client` the new token goes to the REST client and the Mercury socket at once.
async fn ensure_fresh(
    creds: Credentials,
    client: Option<&WebexClient>,
) -> Result<Credentials, RefreshError> {
    if !creds.needs_refresh(now(), REFRESH_MARGIN_SECS) {
        return Ok(creds);
    }
    let _guard = REFRESH_LOCK.lock().await;
    // Another call may have refreshed while this one waited.
    let creds = match auth::load_credentials() {
        Ok(Some(c)) if c.is_oauth() => c,
        _ => creds,
    };
    if !creds.needs_refresh(now(), REFRESH_MARGIN_SECS) {
        if let Some(c) = client {
            c.set_token(creds.access_token.clone());
        }
        return Ok(creds);
    }
    if creds.refresh_ended(now()) {
        return Err(RefreshError::Ended);
    }
    let client_id = Settings::load()
        .ok()
        .and_then(|s| s.oauth_client_id)
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| RefreshError::Other("No OAuth client id is set.".into()))?;
    let fresh = refresh_credentials(TOKEN_URL, client_id.trim(), &creds).await?;
    auth::save_credentials(&fresh).map_err(|e| RefreshError::Other(e.to_string()))?;
    if let Some(c) = client {
        c.set_token(fresh.access_token.clone());
    }
    Ok(fresh)
}

/// What the loopback listener found in one request.
#[derive(Debug, PartialEq)]
enum Callback {
    Code(String),
    Denied(String),
    /// The redirect had no query. The code may sit in the URI fragment.
    Fragment,
    Other,
}

fn parse_callback(target: &str, state: &str) -> Callback {
    let Ok(url) = reqwest::Url::parse(&format!("http://127.0.0.1{target}")) else {
        return Callback::Other;
    };
    if url.path() != "/callback" {
        return Callback::Other;
    }
    let (mut code, mut error, mut got_state) = (None, None, None);
    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "error_description" | "error" if error.is_none() => {
                error = Some(v.chars().take(200).collect::<String>())
            }
            "state" => got_state = Some(v.into_owned()),
            _ => {}
        }
    }
    if let Some(e) = error {
        return Callback::Denied(e);
    }
    match (code, got_state) {
        (Some(c), Some(s)) if s == state => Callback::Code(c),
        (Some(_), _) => Callback::Denied("The state value did not match.".into()),
        _ => Callback::Fragment,
    }
}

const PAGE_DONE: &str = "<!doctype html><meta charset=utf-8><title>rustyex</title><body style=\"font:16px system-ui;padding:3em\">You can close this window and return to rustyex.</body>";
const PAGE_FAILED: &str = "<!doctype html><meta charset=utf-8><title>rustyex</title><body style=\"font:16px system-ui;padding:3em\">The login failed. Return to rustyex for details.</body>";
/// Moves a fragment to the query, because the listener cannot read a fragment.
const PAGE_FRAGMENT: &str = "<!doctype html><meta charset=utf-8><title>rustyex</title><body style=\"font:16px system-ui;padding:3em\"><script>if(location.hash.length>1){location.replace('/callback?'+location.hash.slice(1))}else{document.body.textContent='No login data arrived. Return to rustyex.'}</script></body>";

async fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let msg = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(msg.as_bytes()).await;
    let _ = stream.shutdown().await;
}

/// Reads the request target of one HTTP request.
async fn read_target(stream: &mut TcpStream) -> Option<String> {
    let mut buf = vec![0u8; 8192];
    let mut len = 0;
    loop {
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buf[len..]))
            .await
            .ok()?
            .ok()?;
        if n == 0 {
            return None;
        }
        len += n;
        if buf[..len].windows(2).any(|w| w == b"\r\n") || len == buf.len() {
            break;
        }
    }
    let line = std::str::from_utf8(&buf[..len]).ok()?.lines().next()?;
    let mut parts = line.split(' ');
    (parts.next()? == "GET").then(|| parts.next().map(str::to_string))?
}

/// Accepts connections until one carries the code or an error.
async fn wait_for_code(listener: TcpListener, state: &str) -> CmdResult<String> {
    loop {
        let (mut stream, _) = listener.accept().await.map_err(|e| e.to_string())?;
        let Some(target) = read_target(&mut stream).await else {
            respond(&mut stream, "400 Bad Request", PAGE_FAILED).await;
            continue;
        };
        match parse_callback(&target, state) {
            Callback::Code(c) => {
                respond(&mut stream, "200 OK", PAGE_DONE).await;
                return Ok(c);
            }
            Callback::Denied(e) => {
                tracing::warn!("oauth login refused: {e}");
                let safe: String = e
                    .chars()
                    .filter(|c| c.is_alphanumeric() || " .,:_-'/".contains(*c))
                    .collect();
                let page = PAGE_FAILED.replace(
                    "Return to rustyex for details.",
                    &format!("Webex answered: {safe}"),
                );
                respond(&mut stream, "200 OK", &page).await;
                return Err(format!("Webex login failed: {e}"));
            }
            Callback::Fragment => respond(&mut stream, "200 OK", PAGE_FRAGMENT).await,
            Callback::Other => respond(&mut stream, "404 Not Found", PAGE_FAILED).await,
        }
    }
}

/// Binds the first free port of the registered three.
async fn bind_listener() -> CmdResult<(TcpListener, u16)> {
    for port in PORTS {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", port)).await {
            return Ok((l, port));
        }
    }
    Err(format!(
        "The ports {}, {} and {} are busy. Close the program that uses them and try again.",
        PORTS[0], PORTS[1], PORTS[2]
    ))
}

async fn run_oauth(
    app: &AppHandle,
    client_id: &str,
    scope: &str,
    cancel: tokio::sync::oneshot::Receiver<()>,
) -> CmdResult<Credentials> {
    let (listener, port) = bind_listener().await?;
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let verifier = random_b64(48)?;
    let state = random_b64(16)?;
    let url = authorize_url(
        client_id,
        &redirect_uri,
        &pkce_challenge(&verifier),
        &state,
        scope,
    );
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("Could not open the browser: {e}"))?;

    let code = tokio::select! {
        r = wait_for_code(listener, &state) => r?,
        _ = cancel => return Err("Login canceled.".into()),
        _ = tokio::time::sleep(LOGIN_TIMEOUT) => return Err("The login took too long. Try again.".into()),
    };
    exchange_code(TOKEN_URL, client_id, &code, &verifier, &redirect_uri).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{body_string_contains, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[test]
    fn pkce_matches_the_rfc_vector() {
        assert_eq!(
            pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn authorize_url_has_all_parameters() {
        let u = reqwest::Url::parse(&authorize_url(
            "cid",
            "http://127.0.0.1:47821/callback",
            "chal",
            "st",
            SCOPES,
        ))
        .unwrap();
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(q["client_id"], "cid");
        assert_eq!(q["response_type"], "code");
        assert_eq!(q["redirect_uri"], "http://127.0.0.1:47821/callback");
        assert_eq!(q["code_challenge"], "chal");
        assert_eq!(q["code_challenge_method"], "S256");
        assert_eq!(q["state"], "st");
        assert!(q["scope"].contains("spark:all"));
    }

    #[test]
    fn default_login_scopes_have_no_optional_scope() {
        assert_eq!(login_scopes(&[]), SCOPES);
        assert!(!login_scopes(&[]).contains("transcripts"));
    }

    #[test]
    fn optional_login_scopes_are_added_once_and_filtered() {
        let on = vec![
            "meeting:summaries_read".to_string(),
            "meeting:summaries_read".to_string(),
            "spark:everything".to_string(),
        ];
        let s = login_scopes(&on);
        assert_eq!(s, format!("{SCOPES} meeting:summaries_read"));
    }

    #[test]
    fn callback_parsing() {
        assert_eq!(
            parse_callback("/callback?code=abc&state=s1", "s1"),
            Callback::Code("abc".into())
        );
        assert!(matches!(
            parse_callback("/callback?code=abc&state=bad", "s1"),
            Callback::Denied(_)
        ));
        assert!(matches!(
            parse_callback("/callback?error=access_denied", "s1"),
            Callback::Denied(_)
        ));
        assert_eq!(parse_callback("/callback", "s1"), Callback::Fragment);
        assert_eq!(parse_callback("/favicon.ico", "s1"), Callback::Other);
    }

    #[tokio::test]
    async fn listener_takes_the_code_after_a_fragment_page() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let task = tokio::spawn(async move { wait_for_code(listener, "s1").await });
        let http = reqwest::Client::new();
        let page = http
            .get(format!("http://127.0.0.1:{port}/callback"))
            .send()
            .await
            .unwrap()
            .text()
            .await
            .unwrap();
        assert!(page.contains("location.hash"));
        http.get(format!(
            "http://127.0.0.1:{port}/callback?code=abc&state=s1"
        ))
        .send()
        .await
        .unwrap();
        assert_eq!(task.await.unwrap().unwrap(), "abc");
    }

    #[tokio::test]
    async fn exchange_sends_the_verifier_and_reads_the_expiry() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/access_token"))
            .and(body_string_contains("grant_type=authorization_code"))
            .and(body_string_contains("code_verifier=ver"))
            .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
                "access_token": "A", "refresh_token": "R", "expires_in": 1000, "refresh_token_expires_in": 5000
            })))
            .expect(1)
            .mount(&server)
            .await;
        let c = exchange_code(
            &format!("{}/access_token", server.uri()),
            "cid",
            "code",
            "ver",
            "http://127.0.0.1:1/callback",
        )
        .await
        .unwrap();
        assert_eq!(c.access_token, "A");
        assert_eq!(c.refresh_token.as_deref(), Some("R"));
        let t = now();
        assert!((c.expires_at.unwrap() - t - 1000).abs() <= 2);
        assert!((c.refresh_expires_at.unwrap() - t - 5000).abs() <= 2);
    }

    #[tokio::test]
    async fn refresh_keeps_the_old_refresh_token_when_the_answer_has_none() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_string_contains("grant_type=refresh_token"))
            .and(body_string_contains("refresh_token=R1"))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(serde_json::json!({"access_token": "A2", "expires_in": 100})),
            )
            .mount(&server)
            .await;
        let old = Credentials {
            access_token: "A1".into(),
            refresh_token: Some("R1".into()),
            expires_at: Some(1),
            refresh_expires_at: Some(99),
        };
        let c = refresh_credentials(&server.uri(), "cid", &old)
            .await
            .ok()
            .unwrap();
        assert_eq!(c.access_token, "A2");
        assert_eq!(c.refresh_token.as_deref(), Some("R1"));
        assert_eq!(c.refresh_expires_at, Some(99));
    }

    #[test]
    fn warns_after_repeated_failures_or_an_expired_token() {
        // One network drop with a valid token stays silent.
        assert!(!should_warn(1, Some(1_000), 500));
        assert!(!should_warn(2, None, 500));
        assert!(should_warn(WARN_AFTER_FAILURES, Some(1_000), 500));
        // The access token ran out, so the user already feels it.
        assert!(should_warn(1, Some(500), 500));
        assert!(should_warn(1, Some(100), 500));
    }

    #[tokio::test]
    async fn refresh_with_http_400_means_login_again() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(400).set_body_string("{\"message\":\"bad\"}"))
            .mount(&server)
            .await;
        let old = Credentials {
            access_token: "A".into(),
            refresh_token: Some("R".into()),
            expires_at: Some(1),
            refresh_expires_at: None,
        };
        assert!(matches!(
            refresh_credentials(&server.uri(), "cid", &old).await,
            Err(RefreshError::Ended)
        ));
    }

    /// Log writer that keeps everything in memory.
    #[derive(Clone, Default)]
    struct Capture(Arc<Mutex<Vec<u8>>>);
    impl std::io::Write for Capture {
        fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for Capture {
        type Writer = Capture;
        fn make_writer(&'a self) -> Capture {
            self.clone()
        }
    }

    #[tokio::test]
    async fn tokens_never_reach_the_logs() {
        let cap = Capture::default();
        let sub = tracing_subscriber::fmt()
            .with_max_level(tracing::Level::TRACE)
            .with_writer(cap.clone())
            .finish();
        let _guard = tracing::subscriber::set_default(sub);
        // Other tests may have cached "no subscriber" for the log calls.
        tracing::callsite::rebuild_interest_cache();
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
                "access_token": "SECRET-ACCESS", "refresh_token": "SECRET-REFRESH", "expires_in": 10
            })))
            .mount(&server)
            .await;
        let c = exchange_code(
            &server.uri(),
            "cid",
            "SECRET-CODE",
            "SECRET-VERIFIER",
            "http://127.0.0.1:1/callback",
        )
        .await
        .unwrap();
        let _ = format!("{c:?}");
        let logs = String::from_utf8(cap.0.lock().unwrap().clone()).unwrap();
        assert!(!logs.contains("SECRET"));
    }
}
