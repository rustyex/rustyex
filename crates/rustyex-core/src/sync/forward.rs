//! Forwarding of messages. Spec S12.
//! The engine posts the text again with a quote header. It downloads each file with the token and posts it again.

use super::Engine;
use crate::Result;
use crate::view::MessageView;
use std::time::Duration;
use webex_api::{Attachment, Error as ApiError, NewMessage};

/// How often rustyex asks again for a file that Webex still scans.
const SCAN_RETRIES: u32 = 5;
const SCAN_WAIT: Duration = Duration::from_secs(2);

/// Builds the markdown of a forwarded message. The comment comes first, then the quote.
pub(crate) fn forward_markdown(comment: &str, author: &str, space: &str, text: &str) -> String {
    let mut quote = format!("> Forwarded from **{}** in {}", author.trim(), space.trim());
    for line in text.trim().lines() {
        quote.push_str("\n>");
        if !line.trim().is_empty() {
            quote.push(' ');
            quote.push_str(line);
        }
    }
    let comment = comment.trim();
    if comment.is_empty() {
        quote
    } else {
        format!("{comment}\n\n{quote}")
    }
}

fn io_err(msg: &str) -> crate::Error {
    crate::Error::Io(std::io::Error::other(msg.to_string()))
}

impl Engine {
    /// Forwards a cached message to a space or to a person. Set exactly one target.
    /// The first file goes with the text. Each further file goes in its own message.
    /// Returns the view of the first message that rustyex posted.
    pub async fn forward_message(
        &self,
        message_id: &str,
        target_room_id: Option<&str>,
        target_email: Option<&str>,
        comment: &str,
    ) -> Result<MessageView> {
        let target_room_id = target_room_id.filter(|s| !s.is_empty());
        let target_email = target_email.filter(|s| !s.trim().is_empty());
        if target_room_id.is_some() == target_email.is_some() {
            return Err(io_err("Choose one space or one person to forward to."));
        }
        let source = self
            .store
            .message(message_id)?
            .ok_or_else(|| io_err("The message is not in the cache."))?;
        let space = self
            .store
            .rooms()?
            .into_iter()
            .find(|r| r.id == source.room_id)
            .map(|r| r.title)
            .unwrap_or_else(|| "another space".to_string());
        let markdown = forward_markdown(comment, &source.author_name, &space, &source.text);

        // Download first. A failed download then stops the forward before anything is posted.
        let mut files = Vec::new();
        for url in &source.files {
            files.push(self.download_scanned(url).await?);
        }

        let new = NewMessage {
            room_id: target_room_id.map(str::to_string),
            to_person_email: target_email.map(|s| s.trim().to_string()),
            markdown: Some(markdown),
            ..NewMessage::default()
        };
        let mut files = files.into_iter();
        let first = match files.next() {
            Some(file) => self.client.send_message_with_file(&new, file).await?,
            None => self.client.send_message(&new).await?,
        };
        let view = self.store_sent(first.clone()).await?;
        // A direct target can be a new room. The next files use the room id of the first message.
        for file in files {
            let more = NewMessage {
                room_id: Some(first.room_id.clone()),
                ..NewMessage::default()
            };
            let sent = self.client.send_message_with_file(&more, file).await?;
            self.store_sent(sent).await?;
        }
        Ok(view)
    }

    /// Downloads one file. Webex answers 423 while it scans the file, so rustyex waits and asks again.
    async fn download_scanned(&self, url: &str) -> Result<Attachment> {
        let mut tries = 0;
        loop {
            match self.client.download_file(url).await {
                Ok((file_name, bytes)) => {
                    let mime_type = mime_from_name(&file_name);
                    return Ok(Attachment {
                        file_name,
                        mime_type,
                        bytes,
                    });
                }
                Err(ApiError::Api { status: 423, .. }) if tries < SCAN_RETRIES => {
                    tries += 1;
                    tokio::time::sleep(SCAN_WAIT).await;
                }
                Err(e) => return Err(e.into()),
            }
        }
    }
}

/// Guesses the content type from the file extension.
fn mime_from_name(name: &str) -> String {
    let ext = name
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "pdf" => "application/pdf",
        "txt" => "text/plain",
        "csv" => "text/csv",
        "json" => "application/json",
        "zip" => "application/zip",
        "mp4" => "video/mp4",
        _ => "application/octet-stream",
    }
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use std::sync::Arc;
    use webex_api::{Message, Person, WebexClient};
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn json(body: String) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_raw(body, "application/json")
    }

    fn sent(id: &str, room: &str, text: &str, files: &str) -> String {
        format!(
            r#"{{"id":"{id}","roomId":"{room}","personId":"me","personEmail":"me@example.com","text":"{text}","files":[{files}],"created":"2024-02-01T10:00:00.000Z"}}"#
        )
    }

    async fn setup(files: Vec<String>) -> (MockServer, Engine) {
        let server = MockServer::start().await;
        let store = Arc::new(Store::open_in_memory().unwrap());
        let engine = Engine::new(WebexClient::with_base_url("tok", server.uri()), store);
        let me: Person =
            serde_json::from_str(r#"{"id":"me","displayName":"Me","emails":["me@example.com"]}"#)
                .unwrap();
        engine.store.set_me(&me).unwrap();
        let bob: Person = serde_json::from_str(
            r#"{"id":"bob","displayName":"Bob","emails":["bob@example.com"]}"#,
        )
        .unwrap();
        engine
            .store
            .upsert_people(std::slice::from_ref(&bob))
            .unwrap();
        let list = files
            .iter()
            .map(|f| format!("\"{f}\""))
            .collect::<Vec<_>>()
            .join(",");
        let src = format!(
            r#"{{"id":"src1","roomId":"room1","personId":"bob","text":"hello\nworld","files":[{list}],"created":"2024-01-01T10:00:00.000Z"}}"#
        );
        let src: Message = serde_json::from_str(&src).unwrap();
        engine.store.upsert_messages(&[src]).unwrap();
        (server, engine)
    }

    #[test]
    fn markdown_has_comment_and_quote() {
        let md = forward_markdown("fyi", "Bob", "Team", "a\n\nb");
        assert_eq!(md, "fyi\n\n> Forwarded from **Bob** in Team\n> a\n>\n> b");
        assert_eq!(
            forward_markdown("  ", "Bob", "Team", ""),
            "> Forwarded from **Bob** in Team"
        );
    }

    #[tokio::test]
    async fn forwards_a_text_message_to_a_room() {
        let (server, engine) = setup(vec![]).await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(json(sent("new1", "room2", "x", "")))
            .expect(1)
            .mount(&server)
            .await;
        let view = engine
            .forward_message("src1", Some("room2"), None, "look")
            .await
            .unwrap();
        assert_eq!(view.id, "new1");
        let body =
            String::from_utf8_lossy(&server.received_requests().await.unwrap()[0].body).to_string();
        assert!(body.contains("\"roomId\":\"room2\""), "{body}");
        assert!(body.contains("Forwarded from **Bob**"), "{body}");
        assert!(body.contains("look"), "{body}");
    }

    #[tokio::test]
    async fn forwards_a_file_message_to_a_person() {
        let (server, engine) = setup(vec![]).await;
        let file_url = format!("{}/contents/f1", server.uri());
        let src = format!(
            r#"{{"id":"src2","roomId":"room1","personId":"bob","text":"see file","files":["{file_url}"],"created":"2024-01-02T10:00:00.000Z"}}"#
        );
        engine
            .store
            .upsert_messages(&[serde_json::from_str::<Message>(&src).unwrap()])
            .unwrap();
        Mock::given(method("GET"))
            .and(path("/contents/f1"))
            .respond_with(
                ResponseTemplate::new(200)
                    .insert_header("Content-Disposition", "attachment; filename=\"note.txt\"")
                    .set_body_bytes(b"file bytes".to_vec()),
            )
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(json(sent("new2", "dm1", "x", &format!("\"{file_url}\""))))
            .expect(1)
            .mount(&server)
            .await;
        let view = engine
            .forward_message("src2", None, Some("bob@example.com"), "")
            .await
            .unwrap();
        assert_eq!(view.id, "new2");
        let reqs = server.received_requests().await.unwrap();
        let post = reqs.iter().find(|r| r.method.as_str() == "POST").unwrap();
        let body = String::from_utf8_lossy(&post.body).to_string();
        assert!(
            post.headers
                .get("content-type")
                .unwrap()
                .to_str()
                .unwrap()
                .starts_with("multipart/form-data")
        );
        assert!(body.contains("name=\"toPersonEmail\""), "{body}");
        assert!(body.contains("filename=\"note.txt\""), "{body}");
        assert!(body.contains("file bytes"), "{body}");
    }

    #[tokio::test]
    async fn rejects_zero_or_two_targets() {
        let (_server, engine) = setup(vec![]).await;
        assert!(
            engine
                .forward_message("src1", None, None, "")
                .await
                .is_err()
        );
        assert!(
            engine
                .forward_message("src1", Some("r"), Some("a@b.c"), "")
                .await
                .is_err()
        );
        assert!(
            engine
                .forward_message("missing", Some("r"), None, "")
                .await
                .is_err()
        );
    }
}
