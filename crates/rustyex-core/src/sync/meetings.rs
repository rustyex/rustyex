//! Meetings and the personal meeting room.

use super::Engine;
use crate::error::{Error, Result};
use crate::view::*;
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use std::sync::atomic::{AtomicI64, Ordering};
use webex_api::{MeetingInvitee, NewMeetingBody};

/// The reminder poll asks Webex at most this often.
const REFRESH_SECS: i64 = 300;
/// The reminder fires this many seconds before the start.
const REMINDER_LEAD_SECS: i64 = 60;
/// Millisecond time of the last refresh by the reminder poll.
static LAST_REFRESH_MS: AtomicI64 = AtomicI64::new(0);

fn to_view(m: webex_api::Meeting) -> MeetingView {
    MeetingView {
        id: m.id,
        title: m.title,
        start: m.start,
        end: m.end,
        web_link: m.web_link,
        host_display_name: m.host_display_name,
        meeting_number: m.meeting_number,
        room_id: m.room_id,
        series_id: m.meeting_series_id,
        timezone: m.timezone,
        recurrence: m.recurrence,
        sip_address: m.sip_address,
        agenda: m.agenda,
    }
}

fn body_of(input: &NewMeeting) -> Result<NewMeetingBody> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(Error::Message("A meeting needs a title.".into()));
    }
    if input.end <= input.start {
        return Err(Error::Message(
            "The meeting must end after it starts.".into(),
        ));
    }
    let clean = |v: &Option<String>| {
        v.as_ref()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    Ok(NewMeetingBody {
        title: title.to_string(),
        start: input.start.to_rfc3339_opts(SecondsFormat::Secs, true),
        end: input.end.to_rfc3339_opts(SecondsFormat::Secs, true),
        timezone: clean(&input.timezone),
        recurrence: clean(&input.recurrence),
        agenda: clean(&input.agenda),
        room_id: clean(&input.room_id),
        invitees: input
            .invitees
            .iter()
            .map(|e| e.trim())
            .filter(|e| !e.is_empty())
            .map(|e| MeetingInvitee {
                email: e.to_string(),
                display_name: None,
                co_host: false,
            })
            .collect(),
        send_email: Some(input.send_email.unwrap_or(true)),
    })
}

impl Engine {
    /// Scheduled meetings from one hour ago to seven days ahead, sorted by start.
    pub async fn meetings(&self) -> Result<Vec<MeetingView>> {
        self.meetings_in(None, None).await
    }

    /// Scheduled meetings in a range. The default is one hour ago to seven days ahead.
    /// Falls back to the cache when Webex cannot be reached.
    pub async fn meetings_in(
        &self,
        from: Option<DateTime<Utc>>,
        to: Option<DateTime<Utc>>,
    ) -> Result<Vec<MeetingView>> {
        let now = Utc::now();
        let from = from.unwrap_or(now - Duration::hours(1));
        let to = to.unwrap_or(now + Duration::days(7));
        match self.client.list_meetings(from, to).await {
            Ok(list) => {
                let mut out: Vec<MeetingView> = list.into_iter().map(to_view).collect();
                out.sort_by_key(|m| m.start);
                self.store.replace_meetings_between(from, to, &out)?;
                Ok(out)
            }
            Err(webex_api::Error::Http(_)) => self.store.meetings_between(from, to),
            Err(e) => Err(e.into()),
        }
    }

    /// One meeting by id, straight from Webex.
    pub async fn get_meeting(&self, meeting_id: &str) -> Result<MeetingView> {
        Ok(to_view(self.client.get_meeting(meeting_id).await?))
    }

    /// Creates a meeting or a recurring series.
    pub async fn create_meeting(&self, input: NewMeeting) -> Result<MeetingView> {
        let body = body_of(&input)?;
        let view = to_view(self.client.create_meeting(&body).await?);
        self.store.upsert_meetings(std::slice::from_ref(&view))?;
        Ok(view)
    }

    /// The id to send to Webex. The series id when the scope is "series" and the meeting has one.
    fn target_id(&self, meeting_id: &str, scope: Option<&str>) -> Result<String> {
        if scope == Some("series")
            && let Some(series) = self.store.meeting_series_id(meeting_id)?
        {
            return Ok(series);
        }
        Ok(meeting_id.to_string())
    }

    /// Edits one occurrence or the whole series. Invitees do not change here. Webex edits them with another call.
    pub async fn update_meeting(&self, meeting_id: &str, input: NewMeeting) -> Result<MeetingView> {
        let mut body = body_of(&input)?;
        body.invitees.clear();
        let id = self.target_id(meeting_id, input.scope.as_deref())?;
        let view = to_view(self.client.update_meeting(&id, &body).await?);
        if id != meeting_id {
            // The series edit moves its occurrences. The next list call refills the cache.
            self.store.delete_meeting_cache(meeting_id)?;
        }
        self.store.upsert_meetings(std::slice::from_ref(&view))?;
        Ok(view)
    }

    /// Cancels one occurrence or the whole series.
    pub async fn cancel_meeting(
        &self,
        meeting_id: &str,
        scope: Option<&str>,
        send_email: bool,
    ) -> Result<()> {
        let id = self.target_id(meeting_id, scope)?;
        self.client.delete_meeting(&id, send_email).await?;
        self.store.delete_meeting_cache(meeting_id)?;
        if id != meeting_id {
            self.store.delete_meeting_cache(&id)?;
            self.store.delete_series_cache(&id)?;
        }
        Ok(())
    }

    /// Meetings that start within one minute and have no reminder yet. Each meeting is returned once.
    /// Asks Webex for the next 24 hours at most every 5 minutes and uses the cache in between.
    pub async fn due_meeting_reminders(&self) -> Result<Vec<MeetingView>> {
        let now = Utc::now();
        let last = LAST_REFRESH_MS.load(Ordering::Relaxed);
        if now.timestamp_millis() - last >= REFRESH_SECS * 1000 {
            LAST_REFRESH_MS.store(now.timestamp_millis(), Ordering::Relaxed);
            let from = now - Duration::hours(1);
            // An error here only means the reminder uses the cache.
            let _ = self
                .meetings_in(Some(from), Some(now + Duration::hours(24)))
                .await;
        }
        self.store.take_due_meetings(now, REMINDER_LEAD_SECS)
    }

    pub async fn room_meeting_info(&self, room_id: &str) -> Result<RoomMeetingInfo> {
        let info = self.client.room_meeting_info(room_id).await?;
        Ok(RoomMeetingInfo {
            meeting_link: info.meeting_link,
            sip_address: info.sip_address,
            meeting_number: info.meeting_number,
        })
    }

    /// My personal meeting room. `None` when the API answers 403 or 404.
    pub async fn personal_room(&self) -> Result<Option<PersonalRoom>> {
        match self.client.personal_meeting_room().await {
            Ok(p) => Ok(Some(PersonalRoom {
                topic: p.topic,
                link: p.personal_meeting_room_link,
                sip_address: p.sip_address,
                meeting_number: p.telephony.and_then(|t| t.access_code),
                host_pin: p.host_pin,
            })),
            Err(webex_api::Error::Api {
                status: 403 | 404, ..
            }) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use std::sync::Arc;
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn json(body: &str) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
    }

    async fn setup() -> (MockServer, Engine) {
        let server = MockServer::start().await;
        let store = Arc::new(Store::open_in_memory().unwrap());
        let engine = Engine::new(
            webex_api::WebexClient::with_base_url("tok", server.uri()),
            store,
        );
        (server, engine)
    }

    fn input(scope: Option<&str>) -> NewMeeting {
        NewMeeting {
            title: " Planning ".into(),
            start: Utc::now() + Duration::hours(2),
            end: Utc::now() + Duration::hours(3),
            timezone: Some("Europe/Berlin".into()),
            scope: scope.map(Into::into),
            ..NewMeeting::default()
        }
    }

    const M: &str = r#"{"id":"m1","title":"Planning","start":"2030-01-01T09:00:00Z","end":"2030-01-01T10:00:00Z","webLink":"https://x/m1","meetingSeriesId":"s1"}"#;

    #[tokio::test]
    async fn create_caches_the_meeting() {
        let (server, engine) = setup().await;
        Mock::given(method("POST"))
            .and(path("/meetings"))
            .respond_with(json(M))
            .mount(&server)
            .await;
        let v = engine.create_meeting(input(None)).await.unwrap();
        assert_eq!(v.series_id.as_deref(), Some("s1"));
        assert_eq!(
            engine.store.meeting_series_id("m1").unwrap().as_deref(),
            Some("s1")
        );
    }

    #[tokio::test]
    async fn series_scope_edits_the_series_id() {
        let (server, engine) = setup().await;
        Mock::given(method("POST"))
            .and(path("/meetings"))
            .respond_with(json(M))
            .mount(&server)
            .await;
        Mock::given(method("PUT"))
            .and(path("/meetings/s1"))
            .respond_with(json(M))
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("DELETE"))
            .and(path("/meetings/s1"))
            .respond_with(ResponseTemplate::new(204))
            .expect(1)
            .mount(&server)
            .await;
        engine.create_meeting(input(None)).await.unwrap();
        engine
            .update_meeting("m1", input(Some("series")))
            .await
            .unwrap();
        engine
            .cancel_meeting("m1", Some("series"), false)
            .await
            .unwrap();
        assert!(engine.store.meeting_series_id("m1").unwrap().is_none());
    }

    #[tokio::test]
    async fn rejects_an_empty_title_and_a_reversed_range() {
        let (_server, engine) = setup().await;
        let mut bad = input(None);
        bad.title = "  ".into();
        assert!(engine.create_meeting(bad).await.is_err());
        let mut bad = input(None);
        bad.end = bad.start - Duration::minutes(1);
        assert!(engine.create_meeting(bad).await.is_err());
    }
}
