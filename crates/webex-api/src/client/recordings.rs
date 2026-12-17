//! Recordings endpoints.

use std::path::Path;

use chrono::{DateTime, SecondsFormat, Utc};
use reqwest::Url;
use tokio::io::AsyncWriteExt;

use super::{WebexClient, api_msg};
use crate::error::{Error, Result};
use crate::model::*;

impl WebexClient {
    /// GET /recordings between `from` and `to`. Follows all pages.
    /// Answers 403 when the user has no recordings scope or the site has no recordings.
    pub async fn list_recordings(
        &self,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<Recording>> {
        let mut url = self.url(&["recordings"])?;
        url.query_pairs_mut()
            .append_pair("from", &from.to_rfc3339_opts(SecondsFormat::Millis, true))
            .append_pair("to", &to.to_rfc3339_opts(SecondsFormat::Millis, true))
            .append_pair("max", "100");
        self.list_all(url).await
    }

    /// GET /recordings/{id}. The answer has fresh temporary download links.
    pub async fn get_recording(&self, id: &str) -> Result<Recording> {
        self.get_json(self.url(&["recordings", id])?).await
    }

    /// Streams a temporary download link into `dest`. The link has its own signature,
    /// so the request has no bearer token. Only https links are allowed.
    /// Returns the number of bytes written.
    pub async fn download_recording_link(&self, link: &str, dest: &Path) -> Result<u64> {
        let url = Url::parse(link).map_err(|e| api_msg(format!("invalid download link: {e}")))?;
        let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost"));
        if url.scheme() != "https" && !(local && url.scheme() == "http" && cfg!(debug_assertions)) {
            return Err(api_msg("the download link is not https".into()));
        }
        let mut resp = self.http.get(url).send().await?;
        let status = resp.status();
        if !status.is_success() {
            let message = if status.as_u16() == 403 || status.as_u16() == 410 {
                "The download link expired. Try again.".to_string()
            } else {
                format!("download failed with HTTP {}", status.as_u16())
            };
            return Err(Error::Api {
                status: status.as_u16(),
                message,
                tracking_id: None,
            });
        }
        let mut file = tokio::fs::File::create(dest)
            .await
            .map_err(|e| api_msg(format!("cannot write the file: {e}")))?;
        let mut total = 0u64;
        while let Some(chunk) = resp.chunk().await? {
            file.write_all(&chunk)
                .await
                .map_err(|e| api_msg(format!("cannot write the file: {e}")))?;
            total += chunk.len() as u64;
        }
        file.flush()
            .await
            .map_err(|e| api_msg(format!("cannot write the file: {e}")))?;
        Ok(total)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method, path, query_param};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn json(body: &str) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
    }

    #[tokio::test]
    async fn list_follows_paging() {
        let server = MockServer::start().await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let next = format!("<{}/recordings?cursor=2>; rel=\"next\"", server.uri());
        Mock::given(method("GET")).and(path("/recordings")).and(query_param("max", "100"))
            .and(wiremock::matchers::query_param_is_missing("cursor"))
            .respond_with(json(r#"{"items":[{"id":"r1","topic":"Weekly","durationSeconds":60,"sizeBytes":1000,"createTime":"2026-12-01T10:00:00Z"}]}"#).insert_header("Link", next.as_str()))
            .mount(&server).await;
        Mock::given(method("GET"))
            .and(path("/recordings"))
            .and(query_param("cursor", "2"))
            .respond_with(json(r#"{"items":[{"id":"r2","topic":"Retro"}]}"#))
            .mount(&server)
            .await;
        let from = "2026-11-01T00:00:00Z".parse().unwrap();
        let to = "2026-12-31T00:00:00Z".parse().unwrap();
        let list = client.list_recordings(from, to).await.unwrap();
        assert_eq!(
            list.iter().map(|r| r.id.as_str()).collect::<Vec<_>>(),
            ["r1", "r2"]
        );
        assert_eq!(list[0].duration_seconds, Some(60));
        assert!(list[1].create_time.is_none());
    }

    #[tokio::test]
    async fn detail_has_links_and_download_has_no_token() {
        let server = MockServer::start().await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let body = format!(
            r#"{{"id":"r1","topic":"Weekly","temporaryDirectDownloadLinks":{{"recordingDownloadLink":"{}/dl/r1.mp4","expiration":"2026-12-17T12:00:00Z"}}}}"#,
            server.uri()
        );
        Mock::given(method("GET"))
            .and(path("/recordings/r1"))
            .respond_with(json(&body))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/dl/r1.mp4"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(vec![7u8; 2048]))
            .mount(&server)
            .await;
        let rec = client.get_recording("r1").await.unwrap();
        let link = rec
            .temporary_direct_download_links
            .unwrap()
            .recording_download_link
            .unwrap();
        let dest = std::env::temp_dir().join(format!("rustyex-rec-{}.mp4", std::process::id()));
        let n = client.download_recording_link(&link, &dest).await.unwrap();
        assert_eq!(n, 2048);
        let reqs = server.received_requests().await.unwrap();
        let dl = reqs.iter().find(|r| r.url.path() == "/dl/r1.mp4").unwrap();
        assert!(dl.headers.get("authorization").is_none());
        let _ = std::fs::remove_file(&dest);
    }

    #[tokio::test]
    async fn rejects_plain_http_links() {
        let client = WebexClient::new("tok");
        let dest = std::env::temp_dir().join("rustyex-rec-never.mp4");
        assert!(
            client
                .download_recording_link("http://example.com/a.mp4", &dest)
                .await
                .is_err()
        );
    }
}
