use chrono::{DateTime, Utc};

use super::{WebexClient, parse_json};
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    /// GET /meetingPreferences/personalMeetingRoom. Answers 403 or 404 when the user has no access.
    pub async fn personal_meeting_room(&self) -> Result<PersonalMeetingRoom> {
        self.get_json(self.url(&["meetingPreferences", "personalMeetingRoom"])?)
            .await
    }

    /// GET /meetings for scheduled meetings between `from` and `to`. First page only.
    pub async fn list_meetings(
        &self,
        from: DateTime<Utc>,
        to: DateTime<Utc>,
    ) -> Result<Vec<Meeting>> {
        let mut url = self.url(&["meetings"])?;
        url.query_pairs_mut()
            .append_pair("meetingType", "scheduledMeeting")
            .append_pair(
                "from",
                &from.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            )
            .append_pair(
                "to",
                &to.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            )
            .append_pair("max", "100");
        let list: ListResponse<Meeting> = self.get_json(url).await?;
        Ok(list.items)
    }

    /// GET /meetings/{id}. One meeting or one series. Untested against the real API.
    pub async fn get_meeting(&self, id: &str) -> Result<Meeting> {
        self.get_json(self.url(&["meetings", id])?).await
    }

    /// GET /rooms/{id}/meetingInfo. The personal meeting room of a space.
    pub async fn room_meeting_info(&self, room_id: &str) -> Result<RoomMeeting> {
        self.get_json(self.url(&["rooms", room_id, "meetingInfo"])?)
            .await
    }

    /// POST /meetings. Creates a meeting or a recurring series.
    pub async fn create_meeting(&self, body: &NewMeetingBody) -> Result<Meeting> {
        let url = self.url(&["meetings"])?;
        let resp = self
            .execute(|| self.http.post(url.clone()).json(body))
            .await?;
        parse_json(resp).await
    }

    /// PUT /meetings/{id}. The id of a series edits the series. The id of an occurrence edits that one.
    pub async fn update_meeting(&self, id: &str, body: &NewMeetingBody) -> Result<Meeting> {
        let url = self.url(&["meetings", id])?;
        let resp = self
            .execute(|| self.http.put(url.clone()).json(body))
            .await?;
        parse_json(resp).await
    }

    /// DELETE /meetings/{id}. `send_email` tells Webex to mail the invitees.
    pub async fn delete_meeting(&self, id: &str, send_email: bool) -> Result<()> {
        let mut url = self.url(&["meetings", id])?;
        url.query_pairs_mut()
            .append_pair("sendEmail", if send_email { "true" } else { "false" });
        self.execute(|| self.http.delete(url.clone())).await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{body_partial_json, method, path, query_param};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const MEETING: &str = r#"{"id":"m1","title":"Sync","start":"2026-12-18T09:00:00Z","end":"2026-12-18T09:30:00Z","webLink":"https://x/m1","meetingSeriesId":"s1"}"#;

    fn body() -> NewMeetingBody {
        NewMeetingBody {
            title: "Sync".into(),
            start: "2026-12-18T09:00:00Z".into(),
            end: "2026-12-18T09:30:00Z".into(),
            timezone: Some("Europe/Berlin".into()),
            recurrence: Some("FREQ=WEEKLY;COUNT=3".into()),
            invitees: vec![MeetingInvitee {
                email: "a@example.com".into(),
                display_name: None,
                co_host: false,
            }],
            ..NewMeetingBody::default()
        }
    }

    #[tokio::test]
    async fn create_posts_the_body() {
        let server = MockServer::start().await;
        Mock::given(method("POST")).and(path("/meetings"))
            .and(body_partial_json(serde_json::json!({"title":"Sync","timezone":"Europe/Berlin","recurrence":"FREQ=WEEKLY;COUNT=3","invitees":[{"email":"a@example.com"}]})))
            .respond_with(ResponseTemplate::new(200).set_body_raw(MEETING, "application/json"))
            .mount(&server).await;
        let client = WebexClient::with_base_url("tok", server.uri());
        let m = client.create_meeting(&body()).await.unwrap();
        assert_eq!(m.id, "m1");
        assert_eq!(m.meeting_series_id.as_deref(), Some("s1"));
    }

    #[tokio::test]
    async fn get_reads_one_meeting() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/meetings/m1"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(MEETING, "application/json"))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        assert_eq!(client.get_meeting("m1").await.unwrap().title, "Sync");
    }

    #[tokio::test]
    async fn update_puts_to_the_id() {
        let server = MockServer::start().await;
        Mock::given(method("PUT"))
            .and(path("/meetings/m1"))
            .respond_with(ResponseTemplate::new(200).set_body_raw(MEETING, "application/json"))
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        assert_eq!(
            client.update_meeting("m1", &body()).await.unwrap().title,
            "Sync"
        );
    }

    #[tokio::test]
    async fn delete_sends_the_email_flag() {
        let server = MockServer::start().await;
        Mock::given(method("DELETE"))
            .and(path("/meetings/m1"))
            .and(query_param("sendEmail", "true"))
            .respond_with(ResponseTemplate::new(204))
            .expect(1)
            .mount(&server)
            .await;
        let client = WebexClient::with_base_url("tok", server.uri());
        client.delete_meeting("m1", true).await.unwrap();
    }
}
