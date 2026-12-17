mod attachments;
mod files;
mod meetings;
mod memberships;
mod messages;
mod people;
mod recordings;
mod rooms;
mod teams;
mod transcripts;

use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use reqwest::header::{LINK, RETRY_AFTER};
use reqwest::{RequestBuilder, Response, StatusCode, Url};
use serde::de::DeserializeOwned;
use tokio::sync::mpsc;

use crate::error::{Error, Result};
use crate::events::EventStream;
use crate::mercury::{self, Device};
use crate::model::ListResponse;

pub const DEFAULT_BASE_URL: &str = "https://webexapis.com/v1";

/// Longest wait that the client accepts for one Retry-After header.
const MAX_RETRY_WAIT_SECS: u64 = 30;
/// Stop after this many pages to avoid endless loops.
const MAX_PAGES: usize = 500;

/// REST client. Cheap to clone. Follows the `Link: rel="next"` header for pagination
/// and retries once on HTTP 429 after `Retry-After`.
#[derive(Clone)]
pub struct WebexClient {
    http: reqwest::Client,
    base_url: String,
    /// Shared with the Mercury task, so a refreshed token reaches both at once.
    token: Arc<RwLock<String>>,
    wdm_url: String,
}

impl WebexClient {
    pub fn new(token: impl Into<String>) -> Self {
        Self::with_base_url(token, DEFAULT_BASE_URL)
    }

    /// Used by tests to point the client at a mock server.
    pub fn with_base_url(token: impl Into<String>, base_url: impl Into<String>) -> Self {
        Self {
            http: reqwest::Client::new(),
            base_url: base_url.into(),
            token: Arc::new(RwLock::new(token.into())),
            wdm_url: mercury::DEFAULT_WDM_URL.to_string(),
        }
    }

    /// Sets the device registration url. Used by tests.
    pub fn with_wdm_url(mut self, wdm_url: impl Into<String>) -> Self {
        self.wdm_url = wdm_url.into();
        self
    }

    /// The current access token.
    pub fn token(&self) -> String {
        self.token.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Replaces the access token, for example after an OAuth refresh. Every clone of this client
    /// and the Mercury socket use the new token from the next request or reconnect.
    pub fn set_token(&self, token: impl Into<String>) {
        *self.token.write().unwrap_or_else(|e| e.into_inner()) = token.into();
    }

    /// Registers a new device and opens the Mercury websocket.
    /// Prefer `connect_events_with_device`, which reuses a device from an earlier start.
    pub async fn connect_events(&self) -> Result<EventStream> {
        self.connect_events_with_device(None).await
    }

    /// Returns a registered device. With `stored` it refreshes that device with PUT and registers
    /// a new one only when Webex answers 404. On "excessive device registrations" it deletes the
    /// old rustyex devices and tries once more.
    pub async fn register_device(&self, stored: Option<&str>) -> Result<Device> {
        mercury::register_device(&self.http, &self.wdm_url, &self.token(), stored).await
    }

    /// Deletes a device. A device that is already gone is not an error.
    pub async fn delete_device(&self, device_url: &str) -> Result<()> {
        mercury::delete_device(&self.http, &self.wdm_url, &self.token(), device_url).await
    }

    /// Reuses the device at `stored` or registers one, then opens the Mercury websocket.
    /// The stream reconnects on its own with backoff. `EventStream::device_url` returns the
    /// device url to store for the next start.
    pub async fn connect_events_with_device(&self, stored: Option<&str>) -> Result<EventStream> {
        let device = self.register_device(stored).await?;
        let device_url = Arc::new(Mutex::new(device.url.clone()));
        let (tx, rx) = mpsc::channel(256);
        tokio::spawn(mercury::run(
            self.http.clone(),
            self.wdm_url.clone(),
            self.token.clone(),
            device,
            device_url.clone(),
            tx,
        ));
        Ok(EventStream { rx, device_url })
    }

    // ---- helpers ----

    fn url(&self, segments: &[&str]) -> Result<Url> {
        let mut url =
            Url::parse(&self.base_url).map_err(|e| api_msg(format!("invalid base url: {e}")))?;
        url.path_segments_mut()
            .map_err(|_| api_msg("base url cannot have path segments".into()))?
            .pop_if_empty()
            .extend(segments);
        Ok(url)
    }

    /// The token must not leave the host of the base url.
    fn check_same_origin(&self, url: &Url) -> Result<()> {
        let base =
            Url::parse(&self.base_url).map_err(|e| api_msg(format!("invalid base url: {e}")))?;
        if base.origin() == url.origin() {
            Ok(())
        } else {
            Err(api_msg(format!(
                "refusing to send the token to {}",
                url.origin().ascii_serialization()
            )))
        }
    }

    async fn get_json<T: DeserializeOwned>(&self, url: Url) -> Result<T> {
        let resp = self.execute(|| self.http.get(url.clone())).await?;
        parse_json(resp).await
    }

    /// Follows `Link: rel="next"` until the last page.
    async fn list_all<T: DeserializeOwned>(&self, first: Url) -> Result<Vec<T>> {
        let mut out = Vec::new();
        let mut next = Some(first);
        let mut pages = 0;
        while let Some(url) = next.take() {
            let resp = self.execute(|| self.http.get(url.clone())).await?;
            next = next_link(&resp, &url);
            if let Some(n) = &next {
                self.check_same_origin(n)?;
            }
            let list: ListResponse<T> = parse_json(resp).await?;
            out.extend(list.items);
            pages += 1;
            if pages >= MAX_PAGES {
                break;
            }
        }
        Ok(out)
    }

    /// Sends a request with the bearer token. Retries once on HTTP 429.
    async fn execute(&self, build: impl Fn() -> RequestBuilder) -> Result<Response> {
        let mut retried = false;
        loop {
            let resp = build().bearer_auth(self.token()).send().await?;
            let status = resp.status();
            if status.is_success() {
                return Ok(resp);
            }
            if status == StatusCode::UNAUTHORIZED {
                return Err(Error::Unauthorized);
            }
            if status == StatusCode::TOO_MANY_REQUESTS {
                let secs = resp
                    .headers()
                    .get(RETRY_AFTER)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.trim().parse::<u64>().ok())
                    .unwrap_or(1);
                if retried || secs > MAX_RETRY_WAIT_SECS {
                    return Err(Error::RateLimited {
                        retry_after_secs: secs,
                    });
                }
                retried = true;
                tokio::time::sleep(Duration::from_secs(secs)).await;
                continue;
            }
            let bytes = resp.bytes().await.unwrap_or_default();
            return Err(api_error_from(status, &bytes));
        }
    }
}

async fn parse_json<T: DeserializeOwned>(resp: Response) -> Result<T> {
    let bytes = resp.bytes().await?;
    Ok(serde_json::from_slice(&bytes)?)
}

fn api_msg(message: String) -> Error {
    Error::Api {
        status: 0,
        message,
        tracking_id: None,
    }
}

/// Builds `Error::Api` from an error response. The body looks like
/// `{"message": "...", "errors": [{"description": "..."}], "trackingId": "..."}`.
pub(crate) fn api_error_from(status: StatusCode, body: &[u8]) -> Error {
    let json: Option<serde_json::Value> = serde_json::from_slice(body).ok();
    let field = |name: &str| {
        json.as_ref()
            .and_then(|j| j.get(name))
            .and_then(|v| v.as_str())
            .map(str::to_string)
    };
    let message = field("message")
        .or_else(|| {
            json.as_ref()
                .and_then(|j| j.pointer("/errors/0/description"))
                .and_then(|v| v.as_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| status.canonical_reason().unwrap_or("error").to_string());
    Error::Api {
        status: status.as_u16(),
        message,
        tracking_id: field("trackingId"),
    }
}

/// Reads the url with `rel="next"` from the Link headers.
fn next_link(resp: &Response, current: &Url) -> Option<Url> {
    for value in resp.headers().get_all(LINK) {
        let Ok(value) = value.to_str() else { continue };
        for part in value.split(',') {
            let part = part.trim();
            let (Some(start), Some(end)) = (part.find('<'), part.find('>')) else {
                continue;
            };
            let params = part[end + 1..].replace(' ', "");
            if params.contains("rel=\"next\"") || params.contains("rel=next") {
                return current.join(&part[start + 1..end]).ok();
            }
        }
    }
    None
}

#[cfg(test)]
mod token_tests {
    use super::*;

    #[test]
    fn set_token_reaches_clones() {
        let a = WebexClient::new("one");
        let b = a.clone();
        a.set_token("two");
        assert_eq!(b.token(), "two");
    }
}
