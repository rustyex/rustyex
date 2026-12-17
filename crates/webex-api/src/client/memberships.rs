use super::{WebexClient, parse_json};
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    /// POST /memberships. Adds a person to a space by email.
    pub async fn add_membership(&self, room_id: &str, person_email: &str) -> Result<Membership> {
        let url = self.url(&["memberships"])?;
        let body = serde_json::json!({ "roomId": room_id, "personEmail": person_email });
        let resp = self
            .execute(|| self.http.post(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// DELETE /memberships/{id}. Removes a person from a space, or leaves it when the id is your own.
    pub async fn delete_membership(&self, id: &str) -> Result<()> {
        let url = self.url(&["memberships", id])?;
        self.execute(|| self.http.delete(url.clone())).await?;
        Ok(())
    }

    /// PUT /memberships/{id}. Sets the moderator role or the hidden flag. Only the given fields are sent.
    pub async fn update_membership(
        &self,
        id: &str,
        is_moderator: Option<bool>,
        is_room_hidden: Option<bool>,
    ) -> Result<Membership> {
        let url = self.url(&["memberships", id])?;
        let mut body = serde_json::Map::new();
        if let Some(v) = is_moderator {
            body.insert("isModerator".into(), v.into());
        }
        if let Some(v) = is_room_hidden {
            body.insert("isRoomHidden".into(), v.into());
        }
        let body = serde_json::Value::Object(body);
        let resp = self
            .execute(|| self.http.put(url.clone()).json(&body))
            .await?;
        parse_json(resp).await
    }

    /// GET /memberships for one person in one space. Empty when the person is not a member.
    pub async fn find_membership(&self, room_id: &str, person_id: &str) -> Result<Vec<Membership>> {
        let mut url = self.url(&["memberships"])?;
        url.query_pairs_mut()
            .append_pair("roomId", room_id)
            .append_pair("personId", person_id);
        let list: ListResponse<Membership> = self.get_json(url).await?;
        Ok(list.items)
    }

    pub async fn list_memberships(&self, room_id: &str) -> Result<Vec<Membership>> {
        let mut url = self.url(&["memberships"])?;
        url.query_pairs_mut()
            .append_pair("roomId", room_id)
            .append_pair("max", "1000");
        self.list_all(url).await
    }
}

#[cfg(test)]
mod tests {
    use crate::WebexClient;
    use wiremock::matchers::{body_json, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const MEMBERSHIP: &str = r#"{"id":"m1","roomId":"r1","personId":"p1","isModerator":true,"isRoomHidden":true,"created":"2024-01-01T00:00:00.000Z"}"#;

    #[tokio::test]
    async fn moderator_body_has_only_is_moderator() {
        let server = MockServer::start().await;
        Mock::given(method("PUT"))
            .and(path("/memberships/m1"))
            .and(body_json(serde_json::json!({ "isModerator": true })))
            .respond_with(ResponseTemplate::new(200).set_body_raw(MEMBERSHIP, "application/json"))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let m = client
            .update_membership("m1", Some(true), None)
            .await
            .unwrap();
        assert!(m.is_moderator);
    }

    #[tokio::test]
    async fn hide_body_has_only_is_room_hidden() {
        let server = MockServer::start().await;
        Mock::given(method("PUT"))
            .and(path("/memberships/m1"))
            .and(body_json(serde_json::json!({ "isRoomHidden": true })))
            .respond_with(ResponseTemplate::new(200).set_body_raw(MEMBERSHIP, "application/json"))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let m = client
            .update_membership("m1", None, Some(true))
            .await
            .unwrap();
        assert!(m.is_room_hidden);
    }
}
