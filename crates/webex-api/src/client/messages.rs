use super::{WebexClient, parse_json};
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    /// One page of messages, newest first.
    pub async fn list_messages(&self, query: &MessageQuery) -> Result<Vec<Message>> {
        let mut url = self.url(&["messages"])?;
        {
            let mut q = url.query_pairs_mut();
            q.append_pair("roomId", &query.room_id);
            if let Some(v) = &query.parent_id {
                q.append_pair("parentId", v);
            }
            if let Some(v) = &query.before {
                q.append_pair(
                    "before",
                    &v.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                );
            }
            if let Some(v) = &query.before_message {
                q.append_pair("beforeMessage", v);
            }
            if let Some(v) = query.max {
                q.append_pair("max", &v.to_string());
            }
        }
        let list: ListResponse<Message> = self.get_json(url).await?;
        Ok(list.items)
    }

    pub async fn get_message(&self, id: &str) -> Result<Message> {
        self.get_json(self.url(&["messages", id])?).await
    }

    pub async fn send_message(&self, msg: &NewMessage) -> Result<Message> {
        let url = self.url(&["messages"])?;
        let resp = self
            .execute(|| self.http.post(url.clone()).json(msg))
            .await?;
        parse_json(resp).await
    }

    pub async fn edit_message(&self, id: &str, room_id: &str, markdown: &str) -> Result<Message> {
        let url = self.url(&["messages", id])?;
        let body = serde_json::json!({ "roomId": room_id, "markdown": markdown });
        let resp = self
            .execute(|| self.http.put(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    pub async fn delete_message(&self, id: &str) -> Result<()> {
        let url = self.url(&["messages", id])?;
        self.execute(|| self.http.delete(url.clone())).await?;
        Ok(())
    }
}
