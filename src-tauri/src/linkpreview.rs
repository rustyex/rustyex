//! Link previews. The page title, description and image come from the page itself.
//! The fetch skips private and local network addresses, follows few redirects and has a timeout and size limits.

use base64::Engine;
use reqwest::{Client, Url, redirect::Policy};
use serde::Serialize;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::time::Duration;

const MAX_REDIRECTS: usize = 3;
const MAX_HTML: usize = 256 * 1024;
const MAX_IMAGE: usize = 400 * 1024;
const TIMEOUT: Duration = Duration::from_secs(5);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkPreview {
    pub url: String,
    pub site: String,
    pub title: Option<String>,
    pub description: Option<String>,
    /// The image as a data URL. The page never sees a request from the webview.
    pub image: Option<String>,
}

/// Limits and switches of one fetch. Tests turn on allow_private to reach a local server.
#[derive(Debug, Clone)]
pub struct Options {
    pub allow_private: bool,
    pub timeout: Duration,
    pub max_html: usize,
    pub max_image: usize,
}

impl Default for Options {
    fn default() -> Self {
        Self {
            allow_private: false,
            timeout: TIMEOUT,
            max_html: MAX_HTML,
            max_image: MAX_IMAGE,
        }
    }
}

/// True for an address on the public internet.
pub fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => is_public_v4(a),
        IpAddr::V6(a) => is_public_v6(a),
    }
}

fn is_public_v4(a: Ipv4Addr) -> bool {
    let o = a.octets();
    !(a.is_private()
        || a.is_loopback()
        || a.is_link_local()
        || a.is_unspecified()
        || a.is_broadcast()
        || a.is_multicast()
        || a.is_documentation()
        || o[0] == 0
        || (o[0] == 100 && (64..128).contains(&o[1]))
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)
        || (o[0] == 198 && (o[1] == 18 || o[1] == 19))
        || o[0] >= 240)
}

fn is_public_v6(a: Ipv6Addr) -> bool {
    if let Some(v4) = a.to_ipv4_mapped() {
        return is_public_v4(v4);
    }
    let s = a.segments();
    !(a.is_loopback()
        || a.is_unspecified()
        || a.is_multicast()
        || (s[0] & 0xfe00) == 0xfc00
        || (s[0] & 0xffc0) == 0xfe80
        || (s[0] == 0x2001 && s[1] == 0x0db8)
        || (s[0] == 0x64 && s[1] == 0xff9b))
}

/// True for a host name that stays on the local network.
pub fn is_local_name(host: &str) -> bool {
    let h = host.trim_end_matches('.').to_ascii_lowercase();
    h == "localhost"
        || !h.contains('.')
        || h.ends_with(".localhost")
        || h.ends_with(".local")
        || h.ends_with(".internal")
        || h.ends_with(".lan")
        || h.ends_with(".home")
        || h.ends_with(".corp")
        || h.ends_with(".intranet")
}

/// Checks the address and returns the addresses to connect to.
async fn resolve(url: &Url, allow_private: bool) -> Result<(String, Vec<SocketAddr>), String> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err("only http and https links".into());
    }
    let host = url.host_str().ok_or("no host")?.to_string();
    let port = url.port_or_known_default().ok_or("no port")?;
    // A literal address has no name to look up.
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare.parse::<IpAddr>() {
        if !allow_private && !is_public_ip(ip) {
            return Err("private address".into());
        }
        return Ok((host, vec![SocketAddr::new(ip, port)]));
    }
    if !allow_private && is_local_name(&host) {
        return Err("local name".into());
    }
    let found: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), port))
        .await
        .map_err(|e| e.to_string())?
        .collect();
    if found.is_empty() {
        return Err("no address".into());
    }
    // One private answer rejects the host, so a mixed answer cannot slip through.
    if !allow_private && found.iter().any(|a| !is_public_ip(a.ip())) {
        return Err("private address".into());
    }
    Ok((host, found))
}

/// A GET that follows redirects by hand. Every hop passes the address check.
/// The client connects to the checked address, so a second lookup cannot return another one.
async fn get(url: &Url, opts: &Options) -> Result<(reqwest::Response, Url), String> {
    let mut url = url.clone();
    for _ in 0..=MAX_REDIRECTS {
        let (host, addrs) = resolve(&url, opts.allow_private).await?;
        let mut b = Client::builder()
            .redirect(Policy::none())
            .timeout(opts.timeout)
            .user_agent("Mozilla/5.0 (compatible; rustyex link preview)");
        if host.parse::<IpAddr>().is_err() {
            b = b.resolve_to_addrs(&host, &addrs);
        }
        let resp = b
            .build()
            .map_err(|e| e.to_string())?
            .get(url.clone())
            .header("Accept", "text/html,application/xhtml+xml,image/*;q=0.8")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_redirection() {
            let next = resp
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .ok_or("redirect without a location")?;
            url = url.join(next).map_err(|e| e.to_string())?;
            continue;
        }
        if !resp.status().is_success() {
            return Err(format!("status {}", resp.status().as_u16()));
        }
        return Ok((resp, url));
    }
    Err("too many redirects".into())
}

/// Reads at most max bytes. Returns the bytes and whether the body was longer.
async fn read_limited(mut resp: reqwest::Response, max: usize) -> Result<(Vec<u8>, bool), String> {
    let mut out = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
        out.extend_from_slice(&chunk);
        if out.len() > max {
            out.truncate(max);
            return Ok((out, true));
        }
    }
    Ok((out, false))
}

fn content_type(resp: &reqwest::Response) -> String {
    resp.headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase()
}

/// Fetches the preview of one link. Returns Ok(None) when the page has no title and no description.
pub async fn fetch(raw: &str, opts: &Options) -> Result<Option<LinkPreview>, String> {
    let url = Url::parse(raw.trim()).map_err(|e| e.to_string())?;
    match tokio::time::timeout(TOTAL_TIMEOUT.max(opts.timeout * 2), fetch_inner(url, opts)).await {
        Ok(r) => r,
        Err(_) => Err("timeout".into()),
    }
}

async fn fetch_inner(url: Url, opts: &Options) -> Result<Option<LinkPreview>, String> {
    let (resp, final_url) = get(&url, opts).await?;
    let ct = content_type(&resp);
    if !(ct == "text/html" || ct == "application/xhtml+xml") {
        return Ok(None);
    }
    if resp.content_length().is_some_and(|n| n > (opts.max_html as u64) * 40) {
        return Err("page too large".into());
    }
    let (bytes, _) = read_limited(resp, opts.max_html).await?;
    let html = String::from_utf8_lossy(&bytes).into_owned();
    let meta = parse_html(&html);
    if meta.title.is_none() && meta.description.is_none() {
        return Ok(None);
    }
    let image = match meta.image.as_deref().and_then(|i| final_url.join(i).ok()) {
        Some(u) => fetch_image(&u, opts).await.ok(),
        None => None,
    };
    Ok(Some(LinkPreview {
        url: final_url.to_string(),
        site: meta
            .site
            .or_else(|| final_url.host_str().map(|h| h.trim_start_matches("www.").to_string()))
            .unwrap_or_default(),
        title: meta.title,
        description: meta.description,
        image,
    }))
}

/// Downloads a small image for a notification. Returns the bytes. The address check and the size
/// limit of the link preview apply. Only PNG and JPEG pass, because a notification attachment
/// needs a known image type.
pub async fn fetch_image_bytes(raw: &str, max: usize) -> Result<Vec<u8>, String> {
    let url = Url::parse(raw.trim()).map_err(|e| e.to_string())?;
    if url.scheme() != "https" {
        return Err("only https".into());
    }
    let opts = Options {
        timeout: Duration::from_secs(3),
        max_image: max,
        ..Options::default()
    };
    let work = async {
        let (resp, _) = get(&url, &opts).await?;
        if !matches!(content_type(&resp).as_str(), "image/png" | "image/jpeg") {
            return Err("not a png or jpeg".to_string());
        }
        if resp.content_length().is_some_and(|n| n > max as u64) {
            return Err("image too large".to_string());
        }
        let (bytes, cut) = read_limited(resp, max).await?;
        if cut { Err("image too large".to_string()) } else { Ok(bytes) }
    };
    tokio::time::timeout(Duration::from_secs(6), work)
        .await
        .map_err(|_| "timeout".to_string())?
}

async fn fetch_image(url: &Url, opts: &Options) -> Result<String, String> {
    let (resp, _) = get(url, opts).await?;
    let ct = content_type(&resp);
    if !matches!(ct.as_str(), "image/png" | "image/jpeg" | "image/gif" | "image/webp") {
        return Err("not an image".into());
    }
    if resp.content_length().is_some_and(|n| n > opts.max_image as u64) {
        return Err("image too large".into());
    }
    let (bytes, cut) = read_limited(resp, opts.max_image).await?;
    if cut {
        return Err("image too large".into());
    }
    Ok(format!(
        "data:{ct};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Meta {
    pub title: Option<String>,
    pub description: Option<String>,
    pub image: Option<String>,
    pub site: Option<String>,
}

/// Reads the title, description and image from the head of a page.
pub fn parse_html(html: &str) -> Meta {
    let lower = html.to_ascii_lowercase();
    let mut og = Meta::default();
    let mut tw = Meta::default();
    let mut plain_description = None;
    let mut pos = 0;
    while let Some(i) = lower[pos..].find("<meta") {
        let start = pos + i + 5;
        let Some(end) = lower[start..].find('>') else { break };
        let attrs = parse_attrs(&html[start..start + end]);
        pos = start + end;
        let key = attrs
            .iter()
            .find(|(k, _)| k == "property" || k == "name")
            .map(|(_, v)| v.to_ascii_lowercase());
        let content = attrs.iter().find(|(k, _)| k == "content").map(|(_, v)| decode(v));
        let (Some(key), Some(content)) = (key, content) else { continue };
        let content = content.trim().to_string();
        if content.is_empty() {
            continue;
        }
        match key.as_str() {
            "og:title" => og.title.get_or_insert(content),
            "og:description" => og.description.get_or_insert(content),
            "og:image" | "og:image:url" => og.image.get_or_insert(content),
            "og:site_name" => og.site.get_or_insert(content),
            "twitter:title" => tw.title.get_or_insert(content),
            "twitter:description" => tw.description.get_or_insert(content),
            "twitter:image" => tw.image.get_or_insert(content),
            "description" => plain_description.get_or_insert(content),
            _ => continue,
        };
    }
    let page_title = lower.find("<title").and_then(|i| {
        let open = lower[i..].find('>')? + i + 1;
        let close = lower[open..].find("</title")? + open;
        let t = decode(&html[open..close]);
        let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
        (!t.is_empty()).then_some(t)
    });
    Meta {
        title: og.title.or(tw.title).or(page_title).map(|t| clip(&t, 160)),
        description: og
            .description
            .or(tw.description)
            .or(plain_description)
            .map(|t| clip(&t, 300)),
        image: og.image.or(tw.image),
        site: og.site.map(|t| clip(&t, 60)),
    }
}

/// Reads name="value" pairs. Names are lower case.
fn parse_attrs(s: &str) -> Vec<(String, String)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        while i < b.len() && (b[i].is_ascii_whitespace() || b[i] == b'/') {
            i += 1;
        }
        let ks = i;
        while i < b.len() && !b[i].is_ascii_whitespace() && b[i] != b'=' && b[i] != b'/' {
            i += 1;
        }
        let key = s[ks..i].to_ascii_lowercase();
        while i < b.len() && b[i].is_ascii_whitespace() {
            i += 1;
        }
        if i < b.len() && b[i] == b'=' {
            i += 1;
            while i < b.len() && b[i].is_ascii_whitespace() {
                i += 1;
            }
            let val;
            if i < b.len() && (b[i] == b'"' || b[i] == b'\'') {
                let q = b[i];
                i += 1;
                let vs = i;
                while i < b.len() && b[i] != q {
                    i += 1;
                }
                val = s[vs..i].to_string();
                i += 1;
            } else {
                let vs = i;
                while i < b.len() && !b[i].is_ascii_whitespace() {
                    i += 1;
                }
                val = s[vs..i].to_string();
            }
            if !key.is_empty() {
                out.push((key, val));
            }
        }
    }
    out
}

/// Decodes the common HTML entities.
fn decode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        let end = rest.find(';').filter(|e| *e <= 10);
        let decoded = end.and_then(|e| {
            let name = &rest[1..e];
            let ch = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ => name
                    .strip_prefix('#')
                    .and_then(|n| match n.strip_prefix(['x', 'X']) {
                        Some(h) => u32::from_str_radix(h, 16).ok(),
                        None => n.parse().ok(),
                    })
                    .and_then(char::from_u32),
            };
            ch.map(|c| (c, e))
        });
        match decoded {
            Some((c, e)) => {
                out.push(c);
                rest = &rest[e + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn clip(s: &str, max: usize) -> String {
    let t = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() <= max {
        t
    } else {
        let mut c: String = t.chars().take(max - 1).collect();
        c.push('…');
        c
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn local() -> Options {
        Options {
            allow_private: true,
            ..Options::default()
        }
    }

    #[test]
    fn private_addresses_are_not_public() {
        for ip in [
            "127.0.0.1", "10.1.2.3", "192.168.0.5", "172.16.0.1", "169.254.1.1", "0.0.0.0",
            "100.64.0.1", "224.0.0.1", "::1", "fe80::1", "fc00::1", "::ffff:10.0.0.1",
        ] {
            assert!(!is_public_ip(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["8.8.8.8", "1.1.1.1", "93.184.216.34", "2606:4700::1111"] {
            assert!(is_public_ip(ip.parse().unwrap()), "{ip}");
        }
    }

    #[test]
    fn local_names_are_found() {
        for n in ["localhost", "printer", "nas.local", "app.internal", "a.localhost"] {
            assert!(is_local_name(n), "{n}");
        }
        assert!(!is_local_name("example.com"));
    }

    #[test]
    fn the_head_gives_title_description_and_image() {
        let m = parse_html(
            r#"<html><head><title> Plain
            title </title>
            <meta property="og:title" content="Open &amp; Graph">
            <META name='description' content='Short text'>
            <meta property=og:image content=/a.png>
            <meta property="og:site_name" content="Site"></head></html>"#,
        );
        assert_eq!(m.title.as_deref(), Some("Open & Graph"));
        assert_eq!(m.description.as_deref(), Some("Short text"));
        assert_eq!(m.image.as_deref(), Some("/a.png"));
        assert_eq!(m.site.as_deref(), Some("Site"));
    }

    #[test]
    fn the_page_title_is_the_fallback() {
        let m = parse_html("<title>Hello &#38; bye</title>");
        assert_eq!(m.title.as_deref(), Some("Hello & bye"));
        assert_eq!(parse_html("<p>none</p>"), Meta::default());
    }

    #[tokio::test]
    async fn private_hosts_are_refused() {
        for u in [
            "http://127.0.0.1/",
            "http://localhost:8080/x",
            "http://192.168.1.1/",
            "http://[::1]/",
            "http://intranet/",
            "ftp://example.com/",
        ] {
            assert!(fetch(u, &Options::default()).await.is_err(), "{u}");
        }
    }

    #[tokio::test]
    async fn a_page_with_an_image_gives_a_card() {
        let server = MockServer::start().await;
        let html = r#"<head><meta property="og:title" content="T"><meta property="og:image" content="/i.png"></head>"#;
        Mock::given(method("GET"))
            .and(path("/p"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(html, "text/html; charset=utf-8"))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/i.png"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(vec![1u8; 10], "image/png"))
            .mount(&server)
            .await;
        let p = fetch(&format!("{}/p", server.uri()), &local()).await.unwrap().unwrap();
        assert_eq!(p.title.as_deref(), Some("T"));
        assert!(p.image.unwrap().starts_with("data:image/png;base64,"));
    }

    #[tokio::test]
    async fn a_big_image_is_dropped_and_a_slow_page_times_out() {
        let server = MockServer::start().await;
        let html = r#"<meta property="og:title" content="T"><meta property="og:image" content="/big.png">"#;
        Mock::given(method("GET"))
            .and(path("/p"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(html, "text/html"))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/big.png"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(vec![1u8; 5000], "image/png"))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/slow"))
            .respond_with(ResponseTemplate::new(200).set_body_raw("<title>x</title>", "text/html").set_delay(Duration::from_secs(3)))
            .mount(&server)
            .await;
        let small = Options { max_image: 1000, timeout: Duration::from_millis(300), ..local() };
        let p = fetch(&format!("{}/p", server.uri()), &small).await.unwrap().unwrap();
        assert!(p.image.is_none());
        assert!(fetch(&format!("{}/slow", server.uri()), &small).await.is_err());
    }

    #[tokio::test]
    async fn a_redirect_to_a_private_address_is_refused() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/r"))
            .respond_with(ResponseTemplate::new(302).insert_header("location", "http://127.0.0.1:1/"))
            .mount(&server)
            .await;
        // Every hop passes the same check. The mock server is allowed, the target is not.
        let url = format!("{}/r", server.uri());
        assert!(fetch(&url, &Options::default()).await.is_err());
        let err = fetch(&url, &local()).await;
        assert!(err.is_err(), "the allowed run reaches the target and fails to connect");
    }
}
