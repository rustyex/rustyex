use super::{WebexClient, parse_json};
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    /// All rooms of the user, sorted by last activity, all pages.
    pub async fn list_rooms(&self) -> Result<Vec<Room>> {
        let mut url = self.url(&["rooms"])?;
        url.query_pairs_mut()
            .append_pair("sortBy", "lastactivity")
            .append_pair("max", "1000");
        self.list_all(url).await
    }

    pub async fn get_room(&self, id: &str) -> Result<Room> {
        self.get_json(self.url(&["rooms", id])?).await
    }

    /// POST /rooms. Creates a group space. The creator becomes a member.
    pub async fn create_room(&self, title: &str) -> Result<Room> {
        let url = self.url(&["rooms"])?;
        let body = serde_json::json!({ "title": title });
        let resp = self
            .execute(|| self.http.post(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// PUT /rooms/{id}. Sets the title and, when given, the description of a space.
    pub async fn update_room(
        &self,
        id: &str,
        title: &str,
        description: Option<&str>,
    ) -> Result<Room> {
        let url = self.url(&["rooms", id])?;
        let mut body = serde_json::json!({ "title": title });
        if let Some(d) = description {
            body["description"] = serde_json::Value::String(d.to_string());
        }
        let resp = self
            .execute(|| self.http.put(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// PUT /rooms/{id}. Locks or unlocks a space for moderators. Webex needs the title in the body.
    pub async fn set_room_locked(&self, id: &str, title: &str, locked: bool) -> Result<Room> {
        let url = self.url(&["rooms", id])?;
        let body = serde_json::json!({ "title": title, "isLocked": locked });
        let resp = self
            .execute(|| self.http.put(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// PUT /rooms/{id}. Turns announcement mode on or off. Webex needs the title in the body.
    /// Untested against the real API.
    pub async fn set_room_announcement_only(
        &self,
        id: &str,
        title: &str,
        announcement_only: bool,
    ) -> Result<Room> {
        let url = self.url(&["rooms", id])?;
        let body = serde_json::json!({ "title": title, "isAnnouncementOnly": announcement_only });
        let resp = self
            .execute(|| self.http.put(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// DELETE /rooms/{id}. Deletes a space for everybody.
    pub async fn delete_room(&self, id: &str) -> Result<()> {
        let url = self.url(&["rooms", id])?;
        self.execute(|| self.http.delete(url.clone())).await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::WebexClient;
    use wiremock::matchers::{body_json, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[tokio::test]
    async fn lock_body_has_title_and_flag() {
        let server = MockServer::start().await;
        let room = r#"{"id":"r1","title":"Team","type":"group","isLocked":true,"created":"2024-01-01T00:00:00.000Z"}"#;
        Mock::given(method("PUT"))
            .and(path("/rooms/r1"))
            .and(body_json(
                serde_json::json!({ "title": "Team", "isLocked": true }),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_raw(room, "application/json"))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        assert!(
            client
                .set_room_locked("r1", "Team", true)
                .await
                .unwrap()
                .is_locked
        );
    }

    #[tokio::test]
    async fn announcement_body_has_title_and_flag() {
        let server = MockServer::start().await;
        let room = r#"{"id":"r1","title":"Team","type":"group","isAnnouncementOnly":true,"created":"2024-01-01T00:00:00.000Z"}"#;
        Mock::given(method("PUT"))
            .and(path("/rooms/r1"))
            .and(body_json(
                serde_json::json!({ "title": "Team", "isAnnouncementOnly": true }),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_raw(room, "application/json"))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        assert!(
            client
                .set_room_announcement_only("r1", "Team", true)
                .await
                .unwrap()
                .is_announcement_only
        );
    }
}
