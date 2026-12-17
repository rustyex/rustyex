//! Sync engine. Pulls rooms and recent messages through REST into the store,
//! listens on the event stream, and emits `CoreEvent`s for the UI.

mod backfill;
mod events;
mod forward;
mod live;
mod meetings;
mod messages;
mod outbox;
mod people;
mod reminders;
mod rooms;

pub use events::CoreEvent;

use crate::store::Store;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::broadcast;
use webex_api::WebexClient;

pub struct Engine {
    pub client: WebexClient,
    pub store: Arc<Store>,
    pub events: broadcast::Sender<CoreEvent>,
}

const EVENT_CAPACITY: usize = 256;
const ACTIVE_ROOMS: usize = 30;
const PAGE_SIZE: u32 = 50;
const BACKOFF_START: Duration = Duration::from_secs(1);
const BACKOFF_MAX: Duration = Duration::from_secs(60);

impl Engine {
    pub fn new(client: WebexClient, store: Arc<Store>) -> Self {
        let (events, _) = broadcast::channel(EVENT_CAPACITY);
        Self {
            client,
            store,
            events,
        }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<CoreEvent> {
        self.events.subscribe()
    }

    fn emit(&self, event: CoreEvent) {
        if let CoreEvent::ConnectionChanged { status } = &event {
            tracing::info!("connection status {status}");
        }
        // An error only means that nobody listens right now.
        let _ = self.events.send(event);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use webex_api::{Message, Person, WebexEvent};
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn json(body: &str) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
    }

    const PERSON: &str = r#"{"id":"bob","displayName":"Bob","emails":["bob@example.com"]}"#;

    fn room_json(id: &str, title: &str, last: &str) -> String {
        format!(
            r#"{{"id":"{id}","title":"{title}","type":"group","isLocked":false,"lastActivity":"{last}","created":"2024-01-01T00:00:00.000Z"}}"#
        )
    }

    async fn setup() -> (MockServer, Engine) {
        let server = MockServer::start().await;
        let store = Arc::new(Store::open_in_memory().unwrap());
        let engine = Engine::new(WebexClient::with_base_url("tok", server.uri()), store);
        let me: Person =
            serde_json::from_str(r#"{"id":"me","displayName":"Me","emails":["me@example.com"]}"#)
                .unwrap();
        engine.store.set_me(&me).unwrap();
        (server, engine)
    }

    #[tokio::test]
    async fn unregister_device_deletes_it_and_forgets_the_url() {
        let server = MockServer::start().await;
        let client = WebexClient::with_base_url("tok", server.uri())
            .with_wdm_url(format!("{}/wdm/devices", server.uri()));
        let engine = Engine::new(client, Arc::new(Store::open_in_memory().unwrap()));
        let me: Person =
            serde_json::from_str(r#"{"id":"me","displayName":"Me","emails":["me@example.com"]}"#)
                .unwrap();
        engine.store.set_me(&me).unwrap();
        engine
            .store
            .set_device_url("me", &format!("{}/wdm/devices/abc", server.uri()))
            .unwrap();
        Mock::given(method("DELETE"))
            .and(path("/wdm/devices/abc"))
            .respond_with(ResponseTemplate::new(204))
            .expect(1)
            .mount(&server)
            .await;
        engine.unregister_device().await.unwrap();
        assert_eq!(engine.store.device_url("me").unwrap(), None);
        // A second call has nothing to delete and sends no request.
        engine.unregister_device().await.unwrap();
    }

    #[test]
    fn events_use_camel_case_fields() {
        let json = serde_json::to_value(CoreEvent::MessageRemoved {
            message_id: "m".into(),
            room_id: "r".into(),
        })
        .unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "kind": "messageRemoved", "messageId": "m", "roomId": "r" })
        );
    }

    #[tokio::test]
    async fn live_message_updates_last_message_and_room_order() {
        let (server, engine) = setup().await;
        let rooms: Vec<webex_api::Room> = vec![
            serde_json::from_str(&room_json("a", "Alpha", "2024-02-01T00:00:00.000Z")).unwrap(),
            serde_json::from_str(&room_json("b", "Beta", "2024-01-01T00:00:00.000Z")).unwrap(),
        ];
        engine.store.upsert_rooms(&rooms).unwrap();
        assert_eq!(engine.store.rooms().unwrap()[0].id, "a");

        let msg = r#"{"id":"m1","roomId":"b","personId":"bob","text":"hello there","mentionedPeople":["me"],
            "created":"2030-01-01T00:00:00.000Z"}"#;
        Mock::given(method("GET"))
            .and(path("/messages/m1"))
            .respond_with(json(msg))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/people/bob"))
            .respond_with(json(PERSON))
            .mount(&server)
            .await;

        let mut rx = engine.subscribe();
        engine
            .handle_event(WebexEvent::MessageCreated {
                message_id: "m1".into(),
                room_id: "b".into(),
            })
            .await
            .unwrap();

        let rooms = engine.store.rooms().unwrap();
        assert_eq!(rooms[0].id, "b");
        assert_eq!(rooms[0].last_message.as_deref(), Some("hello there"));
        assert_eq!(rooms[0].last_author.as_deref(), Some("Bob"));
        assert_eq!(rooms[0].mention_count, 1);
        assert!(
            matches!(rx.try_recv().unwrap(), CoreEvent::MessageAdded { message } if message.mentions_me)
        );
        assert_eq!(rx.try_recv().unwrap(), CoreEvent::RoomsChanged);
    }

    #[tokio::test]
    async fn edit_and_delete_update_store_and_emit() {
        let (server, engine) = setup().await;
        engine
            .store
            .upsert_rooms(&[serde_json::from_str(&room_json(
                "a",
                "Alpha",
                "2024-02-01T00:00:00.000Z",
            ))
            .unwrap()])
            .unwrap();
        let old: Message = serde_json::from_str(
            r#"{"id":"m1","roomId":"a","personId":"me","text":"old","created":"2024-02-01T00:00:00.000Z"}"#,
        )
        .unwrap();
        engine.store.upsert_messages(&[old]).unwrap();
        let edited = r#"{"id":"m1","roomId":"a","personId":"me","text":"new","markdown":"new",
            "created":"2024-02-01T00:00:00.000Z","updated":"2024-02-01T00:01:00.000Z"}"#;
        Mock::given(method("PUT"))
            .and(path("/messages/m1"))
            .respond_with(json(edited))
            .mount(&server)
            .await;
        Mock::given(method("DELETE"))
            .and(path("/messages/m1"))
            .respond_with(ResponseTemplate::new(204))
            .mount(&server)
            .await;

        let mut rx = engine.subscribe();
        let view = engine.edit_message("m1", "a", "new").await.unwrap();
        assert_eq!(view.text, "new");
        assert!(view.edited);
        assert!(
            matches!(rx.try_recv().unwrap(), CoreEvent::MessageUpdated { message } if message.text == "new")
        );

        engine.delete_message("m1").await.unwrap();
        assert!(engine.store.message("m1").unwrap().is_none());
        let mut saw_removed = false;
        while let Ok(ev) = rx.try_recv() {
            saw_removed |= matches!(ev, CoreEvent::MessageRemoved { ref message_id, ref room_id } if message_id == "m1" && room_id == "a");
        }
        assert!(saw_removed);
    }

    #[tokio::test]
    async fn leave_space_deletes_my_membership_and_room() {
        let (server, engine) = setup().await;
        engine
            .store
            .upsert_rooms(&[serde_json::from_str(&room_json(
                "a",
                "Alpha",
                "2024-02-01T00:00:00.000Z",
            ))
            .unwrap()])
            .unwrap();
        let members = r#"{"items":[
            {"id":"ms1","roomId":"a","personId":"bob","isModerator":false,"created":"2024-01-01T00:00:00.000Z"},
            {"id":"ms2","roomId":"a","personId":"me","isModerator":false,"created":"2024-01-01T00:00:00.000Z"}]}"#;
        Mock::given(method("GET"))
            .and(path("/memberships"))
            .respond_with(json(members))
            .mount(&server)
            .await;
        Mock::given(method("DELETE"))
            .and(path("/memberships/ms2"))
            .respond_with(ResponseTemplate::new(204))
            .expect(1)
            .mount(&server)
            .await;
        engine.leave_space("a").await.unwrap();
        assert!(engine.store.rooms().unwrap().is_empty());
    }

    #[tokio::test]
    async fn start_direct_returns_room() {
        let (server, engine) = setup().await;
        let sent = r#"{"id":"m1","roomId":"d","personId":"me","text":"hi","markdown":"hi","created":"2024-02-01T00:00:00.000Z"}"#;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(json(sent))
            .mount(&server)
            .await;
        let room = r#"{"id":"d","title":"Bob","type":"direct","lastActivity":"2024-02-01T00:00:00.000Z","created":"2024-02-01T00:00:00.000Z"}"#;
        Mock::given(method("GET"))
            .and(path("/rooms/d"))
            .respond_with(json(room))
            .mount(&server)
            .await;
        let members = r#"{"items":[{"id":"x","roomId":"d","personId":"bob","isModerator":false,"created":"2024-01-01T00:00:00.000Z"}]}"#;
        Mock::given(method("GET"))
            .and(path("/memberships"))
            .respond_with(json(members))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/people/bob"))
            .respond_with(json(PERSON))
            .mount(&server)
            .await;
        let view = engine.start_direct("bob@example.com", "hi").await.unwrap();
        assert_eq!(view.id, "d");
        assert!(view.is_direct);
        assert_eq!(view.last_message.as_deref(), Some("hi"));
    }

    #[tokio::test]
    async fn short_people_query_makes_no_request() {
        let (_server, engine) = setup().await;
        assert!(engine.search_people("a").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn personal_room_is_none_on_403_and_404() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/meetingPreferences/personalMeetingRoom"))
            .respond_with(
                ResponseTemplate::new(403).set_body_raw(r#"{"message":"no"}"#, "application/json"),
            )
            .up_to_n_times(1)
            .mount(&server)
            .await;
        assert!(engine.personal_room().await.unwrap().is_none());
        Mock::given(method("GET"))
            .and(path("/meetingPreferences/personalMeetingRoom"))
            .respond_with(ResponseTemplate::new(404))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        assert!(engine.personal_room().await.unwrap().is_none());
        Mock::given(method("GET")).and(path("/meetingPreferences/personalMeetingRoom"))
            .respond_with(json(r#"{"hostPin":"4321","personalMeetingRoomLink":"https://x/me","telephony":{"accessCode":"123"}}"#))
            .mount(&server).await;
        let room = engine.personal_room().await.unwrap().unwrap();
        assert_eq!(room.host_pin.as_deref(), Some("4321"));
        assert_eq!(room.meeting_number.as_deref(), Some("123"));
    }
}
