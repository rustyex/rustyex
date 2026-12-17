use reqwest::Url;
use std::time::Duration;

use reqwest::header::{CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_TYPE, RETRY_AFTER};
use reqwest::{Response, StatusCode};

use super::{MAX_RETRY_WAIT_SECS, WebexClient, api_msg};
use crate::error::{Error, Result};
use crate::model::*;

/// Retries after HTTP 423 while Webex scans a file.
const SCAN_RETRIES: u32 = 3;
/// Wait when a 423 answer has no usable Retry-After header.
const SCAN_DEFAULT_WAIT_SECS: u64 = 2;
/// Text of the error after the last retry. The UI matches "still scanning".
pub const SCANNING_MESSAGE: &str = "Webex is still scanning this file. Try again in a moment.";
/// Text of the error for a file that the organization blocks.
pub const BLOCKED_MESSAGE: &str = "Blocked by your organization";

impl WebexClient {
    /// HEAD on a file URL from `Message::files`. Reads name, size and type from the headers.
    pub async fn file_info(&self, url: &str) -> Result<FileMeta> {
        let url = Url::parse(url).map_err(|e| api_msg(format!("invalid file url: {e}")))?;
        self.check_same_origin(&url)?;
        let resp = self.file_request(&url, true).await?;
        let headers = resp.headers();
        let text = |name| headers.get(name).and_then(|v| v.to_str().ok());
        let name = text(CONTENT_DISPOSITION)
            .and_then(filename_from_disposition)
            .or_else(|| {
                url.path_segments()
                    .and_then(|mut s| s.next_back())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| "file".to_string());
        let size = text(CONTENT_LENGTH).and_then(|v| v.trim().parse::<u64>().ok());
        let mime_type = text(CONTENT_TYPE)
            .map(|v| v.split(';').next().unwrap_or(v).trim().to_ascii_lowercase())
            .filter(|v| !v.is_empty());
        Ok(FileMeta {
            name,
            size,
            mime_type,
        })
    }

    /// Download a file URL from `Message::files` with the bearer token.
    /// Returns the file name from Content-Disposition and the bytes.
    pub async fn download_file(&self, url: &str) -> Result<(String, Vec<u8>)> {
        let url = Url::parse(url).map_err(|e| api_msg(format!("invalid file url: {e}")))?;
        self.check_same_origin(&url)?;
        let resp = self.file_request(&url, false).await?;
        let name = resp
            .headers()
            .get(CONTENT_DISPOSITION)
            .and_then(|v| v.to_str().ok())
            .and_then(filename_from_disposition)
            .or_else(|| {
                url.path_segments()
                    .and_then(|mut s| s.next_back())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| "file".to_string());
        let bytes = resp.bytes().await?;
        Ok((name, bytes.to_vec()))
    }

    /// Sends a GET or HEAD for a file. While Webex scans the file it answers HTTP 423.
    /// The client then waits for `Retry-After` and retries up to three times.
    /// HTTP 410 and 403 mean that the organization blocks the file.
    async fn file_request(&self, url: &Url, head: bool) -> Result<Response> {
        let build = || {
            if head {
                self.http.head(url.clone())
            } else {
                self.http.get(url.clone())
            }
        };
        let mut attempt = 0;
        loop {
            let resp = build().bearer_auth(self.token()).send().await?;
            let status = resp.status();
            if status.is_success() {
                return Ok(resp);
            }
            match status {
                StatusCode::LOCKED => {
                    if attempt >= SCAN_RETRIES {
                        return Err(Error::Api {
                            status: 423,
                            message: SCANNING_MESSAGE.to_string(),
                            tracking_id: None,
                        });
                    }
                    attempt += 1;
                    let secs = resp
                        .headers()
                        .get(RETRY_AFTER)
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.trim().parse::<u64>().ok())
                        .unwrap_or(SCAN_DEFAULT_WAIT_SECS)
                        .min(MAX_RETRY_WAIT_SECS);
                    tokio::time::sleep(Duration::from_secs(secs)).await;
                }
                StatusCode::GONE | StatusCode::FORBIDDEN => {
                    return Err(Error::Api {
                        status: status.as_u16(),
                        message: BLOCKED_MESSAGE.to_string(),
                        tracking_id: None,
                    });
                }
                // Other errors go through the common path for 401 and 429.
                _ => return self.execute(build).await,
            }
        }
    }
}

fn filename_from_disposition(value: &str) -> Option<String> {
    let pos = value.find("filename=")?;
    let rest = value[pos + "filename=".len()..].trim();
    let name = if let Some(stripped) = rest.strip_prefix('"') {
        stripped.split('"').next()?
    } else {
        rest.split(';').next()?.trim()
    };
    (!name.is_empty()).then(|| name.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    async fn setup() -> (MockServer, WebexClient) {
        let server = MockServer::start().await;
        let client = WebexClient::with_base_url("tok", server.uri());
        (server, client)
    }

    #[tokio::test]
    async fn download_retries_after_423() {
        let (server, client) = setup().await;
        Mock::given(method("GET"))
            .and(path("/contents/f1"))
            .respond_with(ResponseTemplate::new(423).insert_header("Retry-After", "0"))
            .up_to_n_times(1)
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/contents/f1"))
            .respond_with(
                ResponseTemplate::new(200)
                    .insert_header("Content-Disposition", "attachment; filename=\"a.txt\"")
                    .set_body_bytes(b"hello".to_vec()),
            )
            .expect(1)
            .mount(&server)
            .await;
        let (name, bytes) = client
            .download_file(&format!("{}/contents/f1", server.uri()))
            .await
            .unwrap();
        assert_eq!(name, "a.txt");
        assert_eq!(bytes, b"hello");
    }

    #[tokio::test]
    async fn download_gives_up_after_three_retries() {
        let (server, client) = setup().await;
        Mock::given(method("GET"))
            .and(path("/contents/f2"))
            .respond_with(ResponseTemplate::new(423).insert_header("Retry-After", "0"))
            .expect(4)
            .mount(&server)
            .await;
        let err = client
            .download_file(&format!("{}/contents/f2", server.uri()))
            .await
            .unwrap_err();
        assert!(
            matches!(err, Error::Api { status: 423, ref message, .. } if message.contains("still scanning"))
        );
    }

    #[tokio::test]
    async fn blocked_file_has_a_clear_error() {
        let (server, client) = setup().await;
        Mock::given(method("GET"))
            .and(path("/contents/f3"))
            .respond_with(ResponseTemplate::new(410))
            .mount(&server)
            .await;
        let err = client
            .download_file(&format!("{}/contents/f3", server.uri()))
            .await
            .unwrap_err();
        assert!(
            matches!(err, Error::Api { status: 410, ref message, .. } if message == BLOCKED_MESSAGE)
        );
    }
}
