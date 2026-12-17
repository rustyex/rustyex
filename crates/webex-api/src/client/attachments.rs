use chrono::{DateTime, Utc};
use reqwest::multipart;

use super::{WebexClient, parse_json};
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    /// POST /messages as multipart/form-data with one file.
    pub async fn send_message_with_file(
        &self,
        msg: &NewMessage,
        file: Attachment,
    ) -> Result<Message> {
        let url = self.url(&["messages"])?;
        let resp = self
            .execute(|| {
                let mut form = multipart::Form::new();
                for (name, value) in [
                    ("roomId", &msg.room_id),
                    ("toPersonEmail", &msg.to_person_email),
                    ("parentId", &msg.parent_id),
                    ("text", &msg.text),
                    ("markdown", &msg.markdown),
                ] {
                    if let Some(v) = value {
                        form = form.text(name, v.clone());
                    }
                }
                let mut part =
                    multipart::Part::bytes(file.bytes.clone()).file_name(file.file_name.clone());
                if let Ok(p) = part.mime_str(&file.mime_type) {
                    part = p;
                } else {
                    part = multipart::Part::bytes(file.bytes.clone())
                        .file_name(file.file_name.clone());
                }
                self.http
                    .post(url.clone())
                    .multipart(form.part("files", part))
            })
            .await?;
        parse_json(resp).await
    }

    /// Reads the attachments of the newest messages of a room, optionally before a time.
    /// The cards of bots are in the result. Other fields of the messages are dropped.
    pub async fn list_message_attachments(
        &self,
        room_id: &str,
        before: Option<DateTime<Utc>>,
        max: u32,
    ) -> Result<Vec<MessageCards>> {
        let mut url = self.url(&["messages"])?;
        {
            let mut q = url.query_pairs_mut();
            q.append_pair("roomId", room_id);
            if let Some(v) = before {
                q.append_pair(
                    "before",
                    &v.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                );
            }
            q.append_pair("max", &max.to_string());
        }
        let list: ListResponse<MessageCards> = self.get_json(url).await?;
        Ok(list.items)
    }

    /// POST /attachment/actions. Sends the inputs of an adaptive card submit.
    pub async fn submit_attachment_action(
        &self,
        message_id: &str,
        inputs: &serde_json::Value,
    ) -> Result<AttachmentAction> {
        let url = self.url(&["attachment", "actions"])?;
        let body = NewAttachmentAction {
            kind: "submit".into(),
            message_id: message_id.into(),
            inputs: inputs.clone(),
        };
        let resp = self
            .execute(|| self.http.post(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use wiremock::matchers::{body_json, header, method, path, query_param};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[tokio::test]
    async fn submit_sends_the_attachment_action_body() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/attachment/actions"))
            .and(header("authorization", "Bearer tok"))
            .and(body_json(
                json!({"type": "submit", "messageId": "m1", "inputs": {"name": "Ada", "ok": true}}),
            ))
            .respond_with(
                ResponseTemplate::new(200)
                    .set_body_json(json!({"id": "a1", "messageId": "m1", "type": "submit"})),
            )
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let done = client
            .submit_attachment_action("m1", &json!({"name": "Ada", "ok": true}))
            .await
            .unwrap();
        assert_eq!(done.id, "a1");
    }

    #[tokio::test]
    async fn lists_attachments_of_a_room() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "r1"))
            .and(query_param("max", "50"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"items": [
                {"id": "m2", "roomId": "r1", "text": "plain"},
                {"id": "m1", "roomId": "r1", "attachments": [
                    {"contentType": ADAPTIVE_CARD_TYPE, "content": {"type": "AdaptiveCard", "version": "1.2", "body": []}}]}
            ]})))
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let items = client
            .list_message_attachments("r1", None, 50)
            .await
            .unwrap();
        assert_eq!(items.len(), 2);
        assert!(items[0].attachments.is_empty());
        assert_eq!(items[1].attachments[0]["contentType"], ADAPTIVE_CARD_TYPE);
    }
}
