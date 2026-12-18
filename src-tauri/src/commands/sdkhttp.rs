//! HTTP for the Webex JS SDK. The webview sends the Origin of the app, and Webex answers 400 to it.
//! That Origin is tauri://localhost on macOS and Linux and http://tauri.localhost on Windows. The SDK shim sends its requests through this command, so no Origin goes out.
//! Only a few Webex hosts are allowed. The command never logs headers, bodies or query strings,
//! because they hold the access token.

use super::CmdResult;
use base64::{Engine as _, engine::general_purpose::STANDARD};
use reqwest::{Client, Method, Url, header::{HeaderMap, HeaderName, HeaderValue}, redirect::Policy};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;
use std::time::Duration;

/// A host must end with one of these.
pub(crate) const HOST_SUFFIXES: [&str; 4] = [".wbx2.com", ".webex.com", ".ciscospark.com", ".webexcontent.com"];
/// Larger responses fail. Encrypted files of a space are the largest case.
const MAX_RESPONSE: usize = 200 * 1024 * 1024;
const MAX_REDIRECTS: usize = 10;
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(300);
/// Headers that the webview forbids or that would bring the Origin problem back.
const DROPPED_HEADERS: [&str; 9] = [
    "host", "origin", "referer", "content-length", "connection", "cookie", "transfer-encoding",
    "accept-encoding", "user-agent",
];

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: Vec<(String, String)>,
    /// The request body as base64. None for no body.
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponse {
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<(String, String)>,
    /// The response body as base64.
    pub body: String,
    /// The url after redirects.
    pub url: String,
}

/// True for an https url on a Webex host without user info.
pub fn host_allowed(url: &Url) -> bool {
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match url.host_str() {
        Some(h) => {
            let h = h.to_ascii_lowercase();
            HOST_SUFFIXES.iter().any(|s| h.ends_with(s) && h.len() > s.len())
        }
        None => false,
    }
}

fn client() -> Result<&'static Client, String> {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    if let Some(c) = CLIENT.get() {
        return Ok(c);
    }
    let c = build_client(host_allowed)?;
    Ok(CLIENT.get_or_init(|| c))
}

/// A client that follows a redirect only when the target passes the check.
fn build_client(allow: fn(&Url) -> bool) -> Result<Client, String> {
    Client::builder()
        .user_agent("rustyex")
        .connect_timeout(Duration::from_secs(20))
        .redirect(Policy::custom(move |a| {
            if a.previous().len() >= MAX_REDIRECTS || !allow(a.url()) {
                a.stop()
            } else {
                a.follow()
            }
        }))
        .build()
        .map_err(|e| e.without_url().to_string())
}

/// Keeps the headers that the client may send.
pub fn clean_headers(list: &[(String, String)]) -> HeaderMap {
    let mut map = HeaderMap::new();
    for (k, v) in list {
        if DROPPED_HEADERS.contains(&k.to_ascii_lowercase().as_str()) {
            continue;
        }
        if let (Ok(name), Ok(value)) = (HeaderName::from_bytes(k.as_bytes()), HeaderValue::from_str(v)) {
            map.append(name, value);
        }
    }
    map
}

/// Runs one request. The allow check applies to the first url and to each redirect.
pub async fn run(client: &Client, req: HttpRequest, allow: fn(&Url) -> bool) -> CmdResult<HttpResponse> {
    let url = Url::parse(&req.url).map_err(|_| "bad url".to_string())?;
    if !allow(&url) {
        return Err("host not allowed".into());
    }
    let method = Method::from_bytes(req.method.to_ascii_uppercase().as_bytes()).map_err(|_| "bad method".to_string())?;
    if !matches!(method, Method::GET | Method::POST | Method::PUT | Method::PATCH | Method::DELETE | Method::HEAD) {
        return Err("method not allowed".into());
    }
    let mut rb = client
        .request(method, url)
        .headers(clean_headers(&req.headers))
        .timeout(req.timeout_ms.filter(|t| *t > 0).map(Duration::from_millis).unwrap_or(DEFAULT_TIMEOUT));
    if let Some(b) = req.body.as_deref().filter(|b| !b.is_empty()) {
        rb = rb.body(STANDARD.decode(b).map_err(|_| "bad body".to_string())?);
    }
    let mut res = rb.send().await.map_err(describe)?;
    let status = res.status();
    let final_url = res.url().clone();
    let headers: Vec<(String, String)> = res
        .headers()
        .iter()
        .filter_map(|(k, v)| v.to_str().ok().map(|v| (k.as_str().to_string(), v.to_string())))
        .collect();
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(describe)? {
        if body.len() + chunk.len() > MAX_RESPONSE {
            return Err("response too large".into());
        }
        body.extend_from_slice(&chunk);
    }
    Ok(HttpResponse {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        headers,
        body: STANDARD.encode(&body),
        url: final_url.to_string(),
    })
}

/// A short error text without the url. A timeout starts with "timeout" so the shim can fire the timeout event.
fn describe(e: reqwest::Error) -> String {
    let e = e.without_url();
    if e.is_timeout() { "timeout".to_string() } else { format!("network error: {e}") }
}

/// Sends one HTTP request for the Webex JS SDK without an Origin header.
#[tauri::command]
pub async fn sdk_http(req: HttpRequest) -> CmdResult<HttpResponse> {
    let c = client()?;
    run(c, req, host_allowed).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn u(s: &str) -> Url { Url::parse(s).unwrap() }

    #[test]
    fn allows_only_webex_hosts_on_https() {
        assert!(host_allowed(&u("https://conv-a.wbx2.com/conversation/api/v1/ping")));
        assert!(host_allowed(&u("https://webexapis.com.webex.com/x")));
        assert!(host_allowed(&u("https://files.ciscospark.com/a")));
        assert!(host_allowed(&u("https://x.webexcontent.com/a?token=1")));
        assert!(host_allowed(&u("https://API.WBX2.COM/a")));
        assert!(!host_allowed(&u("http://conv-a.wbx2.com/a")));
        assert!(!host_allowed(&u("https://wbx2.com/a")));
        assert!(!host_allowed(&u("https://evilwbx2.com/a")));
        assert!(!host_allowed(&u("https://conv-a.wbx2.com.evil.org/a")));
        assert!(!host_allowed(&u("https://example.com/a")));
        assert!(!host_allowed(&u("https://user:pw@conv-a.wbx2.com/a")));
        assert!(!host_allowed(&u("https://127.0.0.1/a")));
    }

    #[test]
    fn drops_origin_and_forbidden_headers() {
        let h = clean_headers(&[
            ("Origin".into(), "tauri://localhost".into()),
            ("origin".into(), "http://tauri.localhost".into()),
            ("Referer".into(), "x".into()),
            ("Cookie".into(), "a=b".into()),
            ("Authorization".into(), "Bearer t".into()),
            ("Content-Type".into(), "application/json".into()),
            ("bad name".into(), "x".into()),
        ]);
        assert!(h.get("origin").is_none());
        assert!(h.get("referer").is_none());
        assert!(h.get("cookie").is_none());
        assert_eq!(h.get("authorization").unwrap(), "Bearer t");
        assert_eq!(h.get("content-type").unwrap(), "application/json");
        assert_eq!(h.len(), 2);
    }

    fn any_host(_: &Url) -> bool { true }

    fn req(method: &str, url: String, body: Option<&[u8]>) -> HttpRequest {
        HttpRequest {
            method: method.into(),
            url,
            headers: vec![("Origin".into(), "tauri://localhost".into()), ("X-Test".into(), "1".into())],
            body: body.map(|b| STANDARD.encode(b)),
            timeout_ms: Some(5000),
        }
    }

    #[tokio::test]
    async fn sends_body_and_returns_binary_and_status() {
        let server = MockServer::start().await;
        Mock::given(method("POST")).and(path("/up")).and(header("x-test", "1"))
            .respond_with(ResponseTemplate::new(201).set_body_bytes(vec![0u8, 255, 1, 2]).insert_header("x-reply", "yes"))
            .mount(&server).await;
        let c = build_client(any_host).unwrap();
        let r = run(&c, req("POST", format!("{}/up", server.uri()), Some(&[9, 8, 7])), any_host).await.unwrap();
        assert_eq!(r.status, 201);
        assert_eq!(STANDARD.decode(&r.body).unwrap(), vec![0u8, 255, 1, 2]);
        assert!(r.headers.iter().any(|(k, v)| k == "x-reply" && v == "yes"));
        let seen = server.received_requests().await.unwrap();
        assert!(seen[0].headers.get("origin").is_none());
        assert_eq!(seen[0].body, vec![9, 8, 7]);
    }

    #[tokio::test]
    async fn returns_error_status_as_a_response() {
        let server = MockServer::start().await;
        Mock::given(method("GET")).respond_with(ResponseTemplate::new(404)).mount(&server).await;
        let c = build_client(any_host).unwrap();
        let r = run(&c, req("GET", format!("{}/x", server.uri()), None), any_host).await.unwrap();
        assert_eq!(r.status, 404);
        assert_eq!(r.body, "");
    }

    #[tokio::test]
    async fn refuses_a_host_that_is_not_allowed_and_bad_input() {
        let c = build_client(host_allowed).unwrap();
        let e = run(&c, req("GET", "https://example.com/a".into(), None), host_allowed).await.unwrap_err();
        assert_eq!(e, "host not allowed");
        let e = run(&c, req("TRACE", "https://a.wbx2.com/a".into(), None), host_allowed).await.unwrap_err();
        assert_eq!(e, "method not allowed");
        assert_eq!(run(&c, req("GET", "nope".into(), None), host_allowed).await.unwrap_err(), "bad url");
        let mut bad = req("POST", "https://a.wbx2.com/a".into(), None);
        bad.body = Some("***".into());
        assert_eq!(run(&c, bad, host_allowed).await.unwrap_err(), "bad body");
    }

    #[tokio::test]
    async fn does_not_follow_a_redirect_to_another_host() {
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path("/go"))
            .respond_with(ResponseTemplate::new(302).insert_header("location", "https://example.com/stolen"))
            .mount(&server).await;
        fn local_only(u: &Url) -> bool { u.host_str() == Some("127.0.0.1") }
        let c = build_client(local_only).unwrap();
        let r = run(&c, req("GET", format!("{}/go", server.uri()), None), local_only).await.unwrap();
        assert_eq!(r.status, 302);
    }
}
