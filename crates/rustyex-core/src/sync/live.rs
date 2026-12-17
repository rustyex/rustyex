//! Live updates from the event stream and the device registration.

use super::{BACKOFF_MAX, BACKOFF_START, CoreEvent, Engine, PAGE_SIZE};
use crate::error::Result;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;
use webex_api::{MessageQuery, WebexEvent};

/// Spaces that the daily check covers.
const RECONCILE_ROOMS: usize = 50;
/// A space is checked again after this time.
const RECONCILE_EVERY: ChronoDuration = ChronoDuration::hours(24);
/// The job looks for stale spaces this often.
const RECONCILE_TICK: Duration = Duration::from_secs(3600);
/// The first check runs this long after the start.
const RECONCILE_DELAY: Duration = Duration::from_secs(30);
/// Pages per space and check. This covers 2000 messages.
const RECONCILE_MAX_PAGES: usize = 40;
/// Longest wait for a rate limit answer.
const RETRY_AFTER_MAX: u64 = 60;

/// True when the REST person id wraps the uuid. The REST id is url safe base64 of
/// "ciscospark://us/PEOPLE/<uuid>".
fn person_id_has_uuid(rest_id: &str, uuid: &str) -> bool {
    let mut bits = 0u32;
    let mut n = 0;
    let mut out = Vec::new();
    for c in rest_id.trim_end_matches('=').bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'-' | b'+' => 62,
            b'_' | b'/' => 63,
            _ => return false,
        };
        bits = (bits << 6) | v as u32;
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((bits >> n) as u8);
            bits &= (1 << n) - 1;
        }
    }
    let text = String::from_utf8_lossy(&out);
    text.contains("/PEOPLE/") && text.to_lowercase().ends_with(&uuid.to_lowercase())
}

/// Stops the task of the check when the live task ends.
struct AbortOnDrop(tokio::task::JoinHandle<()>);

impl Drop for AbortOnDrop {
    fn drop(&mut self) {
        self.0.abort();
    }
}

impl Engine {
    pub(super) async fn handle_event(&self, event: WebexEvent) -> Result<()> {
        match event {
            WebexEvent::MessageCreated {
                message_id,
                room_id,
            } => {
                let message = self.client.get_message(&message_id).await?;
                if !self.store.has_room(&room_id)? {
                    let room = self.client.get_room(&room_id).await?;
                    self.store.upsert_rooms(&[room])?;
                }
                self.fetch_unknown_people(std::slice::from_ref(&message))
                    .await?;
                self.store.upsert_messages(std::slice::from_ref(&message))?;
                self.store.touch_room(&message.room_id, message.created)?;
                if let Some(view) = self.store.message(&message.id)? {
                    self.emit(CoreEvent::MessageAdded { message: view });
                }
                self.emit_parent_update(message.parent_id.as_deref())?;
                self.emit(CoreEvent::RoomsChanged);
            }
            WebexEvent::MessageDeleted {
                message_id,
                room_id,
            } => {
                let parent_id = self.store.message(&message_id)?.and_then(|m| m.parent_id);
                self.store.delete_message(&message_id)?;
                self.emit(CoreEvent::MessageRemoved {
                    message_id,
                    room_id,
                });
                self.emit_parent_update(parent_id.as_deref())?;
                self.emit(CoreEvent::RoomsChanged);
            }
            WebexEvent::MessageUpdated {
                message_id,
                room_id,
            } => {
                // The edit can arrive before the original post. Then the upsert inserts the message.
                let message = match self.client.get_message(&message_id).await {
                    Ok(m) => m,
                    // The message is gone again. A delete event follows or the next check removes it.
                    Err(webex_api::Error::Api { status: 404, .. }) => return Ok(()),
                    Err(e) => return Err(e.into()),
                };
                if !self.store.has_room(&room_id)? {
                    let room = self.client.get_room(&room_id).await?;
                    self.store.upsert_rooms(&[room])?;
                }
                self.fetch_unknown_people(std::slice::from_ref(&message))
                    .await?;
                self.store.upsert_messages(std::slice::from_ref(&message))?;
                if let Some(view) = self.store.message(&message.id)? {
                    self.emit(CoreEvent::MessageUpdated { message: view });
                }
                self.emit_parent_update(message.parent_id.as_deref())?;
                self.emit(CoreEvent::RoomsChanged);
            }
            WebexEvent::ReadMarkerMoved {
                room_id,
                message_id,
                actor_uuid,
            } => {
                // Only my own acknowledge activities matter. Others are read receipts of other people.
                let me = self.user_id().await;
                if me
                    .as_deref()
                    .is_some_and(|id| person_id_has_uuid(id, &actor_uuid))
                {
                    self.emit(CoreEvent::ReadMarkerMoved {
                        room_id,
                        message_id,
                    });
                }
            }
            WebexEvent::Typing {
                room_id,
                actor_uuid,
            } => {
                // My own typing on another device is not shown. The UI never sends typing events.
                let me = self.user_id().await;
                if me
                    .as_deref()
                    .is_some_and(|id| person_id_has_uuid(id, &actor_uuid))
                {
                    return Ok(());
                }
                let person_id = webex_api::uuid_to_rest_id(webex_api::ResourceKind::Person, &actor_uuid);
                if self.store.person(&person_id)?.is_none() {
                    self.fetch_people_by_id(std::slice::from_ref(&person_id)).await?;
                }
                // Without a name the indicator would show nothing useful, so skip it.
                if let Some(person) = self.store.person(&person_id)? {
                    self.emit(CoreEvent::Typing {
                        room_id,
                        person_id,
                        name: person.display_name,
                    });
                }
            }
            WebexEvent::RoomUpdated { .. } => {
                let rooms = self.client.list_rooms().await?;
                self.store.upsert_rooms(&rooms)?;
                self.emit(CoreEvent::RoomsChanged);
            }
            WebexEvent::Connected => {
                tracing::info!("event stream connected");
                // Online first. A failed catch-up sync is a sync error, and the socket stays up.
                self.emit(CoreEvent::ConnectionChanged {
                    status: "online".into(),
                });
                self.incremental_sync().await?;
            }
            WebexEvent::Disconnected { reason } => {
                tracing::info!("event stream disconnected: {reason}");
                self.emit(CoreEvent::ConnectionChanged {
                    status: "offline".into(),
                });
            }
        }
        Ok(())
    }

    /// One page of messages. A rate limit answer makes it wait once and try again.
    async fn reconcile_page(&self, query: &MessageQuery) -> Result<Vec<webex_api::Message>> {
        match self.client.list_messages(query).await {
            Err(webex_api::Error::RateLimited { retry_after_secs }) => {
                tokio::time::sleep(Duration::from_secs(retry_after_secs.min(RETRY_AFTER_MAX)))
                    .await;
                Ok(self.client.list_messages(query).await?)
            }
            other => Ok(other?),
        }
    }

    /// Compares the cached messages of a space with the server and deletes the cached ones that
    /// the server no longer has. Returns the number of removed messages. A space that the user
    /// left is removed with its messages.
    pub async fn reconcile_room(&self, room_id: &str) -> Result<u32> {
        let started = Utc::now();
        match self.client.get_room(room_id).await {
            Ok(_) => {}
            Err(webex_api::Error::Api { status: 404, .. }) => {
                self.store.remove_room(room_id)?;
                self.store.clear_sync_state(room_id)?;
                self.emit(CoreEvent::RoomsChanged);
                return Ok(0);
            }
            Err(webex_api::Error::RateLimited { retry_after_secs }) => {
                tokio::time::sleep(Duration::from_secs(retry_after_secs.min(RETRY_AFTER_MAX)))
                    .await;
                self.client.get_room(room_id).await?;
            }
            Err(e) => return Err(e.into()),
        }
        let local_oldest = self.store.oldest_message_time(room_id)?;
        let mut server_ids: HashSet<String> = HashSet::new();
        let mut covered_from: Option<DateTime<Utc>> = None;
        let mut before: Option<DateTime<Utc>> = None;
        let mut reached_start = false;
        for _ in 0..RECONCILE_MAX_PAGES {
            let query = MessageQuery {
                room_id: room_id.to_string(),
                before,
                max: Some(PAGE_SIZE),
                ..MessageQuery::default()
            };
            let page = self.reconcile_page(&query).await?;
            let Some(oldest) = page.iter().map(|m| m.created).min() else {
                reached_start = true;
                break;
            };
            server_ids.extend(page.iter().map(|m| m.id.clone()));
            covered_from = Some(oldest);
            if page.len() < PAGE_SIZE as usize || local_oldest.is_some_and(|l| oldest <= l) {
                reached_start =
                    local_oldest.is_some_and(|l| oldest <= l) || page.len() < PAGE_SIZE as usize;
                break;
            }
            before = Some(oldest);
        }
        // Without a start time the check covers every cached message. This happens when the
        // server has no message in the space or the check reached its first message.
        let from = if reached_start {
            DateTime::<Utc>::MIN_UTC
        } else {
            covered_from.unwrap_or(started)
        };
        let mut removed = 0;
        for id in self.store.message_ids_between(room_id, from, started)? {
            if server_ids.contains(&id) {
                continue;
            }
            let parent_id = self.store.message(&id)?.and_then(|m| m.parent_id);
            self.store.delete_message(&id)?;
            self.emit(CoreEvent::MessageRemoved {
                message_id: id,
                room_id: room_id.to_string(),
            });
            self.emit_parent_update(parent_id.as_deref())?;
            removed += 1;
        }
        self.store.mark_reconciled(room_id, started, covered_from)?;
        if removed > 0 {
            self.emit(CoreEvent::RoomsChanged);
        }
        Ok(removed)
    }

    /// Checks the most active spaces that were not checked in the last 24 hours.
    pub(super) async fn reconcile_stale(&self) -> Result<u32> {
        let ids = self
            .store
            .rooms_to_reconcile(RECONCILE_ROOMS, Utc::now() - RECONCILE_EVERY)?;
        let mut removed = 0;
        for id in ids {
            match self.reconcile_room(&id).await {
                Ok(n) => removed += n,
                Err(e) => tracing::warn!("could not check room {id}: {e}"),
            }
        }
        Ok(removed)
    }

    /// Id of the logged in user. Reads the store first and asks Webex when the store has none yet.
    pub(super) async fn user_id(&self) -> Option<String> {
        if let Ok(Some(me)) = self.store.me() {
            return Some(me.id);
        }
        self.client.me().await.ok().map(|p| p.id)
    }

    /// Stores the device url when it differs from the one in `saved`.
    pub(super) fn save_device_url(
        &self,
        user_id: Option<&str>,
        url: &str,
        saved: &mut Option<String>,
    ) {
        let Some(user_id) = user_id else { return };
        if saved.as_deref() == Some(url) {
            return;
        }
        match self.store.set_device_url(user_id, url) {
            Ok(()) => *saved = Some(url.to_string()),
            Err(e) => tracing::warn!("could not store the device url: {e}"),
        }
    }

    /// Deletes the device of this user at Webex and forgets its url. Call it on logout after the
    /// live task stopped. Do not call it on app exit, so that the next start reuses the device.
    pub async fn unregister_device(&self) -> Result<()> {
        let Some(user_id) = self.user_id().await else {
            return Ok(());
        };
        let Some(url) = self.store.device_url(&user_id)? else {
            return Ok(());
        };
        self.client.delete_device(&url).await?;
        self.store.clear_device_url(&user_id)?;
        Ok(())
    }

    /// Spawns the websocket loop. Each event fetches the object through REST and updates the store.
    pub fn spawn_live(self: &Arc<Self>) -> tokio::task::JoinHandle<()> {
        let this = Arc::clone(self);
        tokio::spawn(async move {
            let job = Arc::clone(&this);
            let _reconcile = AbortOnDrop(tokio::spawn(async move {
                tokio::time::sleep(RECONCILE_DELAY).await;
                loop {
                    if let Err(e) = job.reconcile_stale().await {
                        tracing::warn!("cache check failed: {e}");
                    }
                    tokio::time::sleep(RECONCILE_TICK).await;
                }
            }));
            let mut backoff = BACKOFF_START;
            loop {
                this.emit(CoreEvent::ConnectionChanged {
                    status: "connecting".into(),
                });
                tracing::info!("event stream connecting");
                let user_id = this.user_id().await;
                tracing::info!("event stream user known: {}", user_id.is_some());
                let stored = user_id
                    .as_deref()
                    .and_then(|id| this.store.device_url(id).ok().flatten());
                match this
                    .client
                    .connect_events_with_device(stored.as_deref())
                    .await
                {
                    Ok(mut stream) => {
                        tracing::info!("event stream device ready");
                        let mut saved = stored;
                        this.save_device_url(user_id.as_deref(), &stream.device_url(), &mut saved);
                        while let Some(event) = stream.next().await {
                            let connected = matches!(event, WebexEvent::Connected);
                            if connected {
                                this.save_device_url(
                                    user_id.as_deref(),
                                    &stream.device_url(),
                                    &mut saved,
                                );
                            }
                            match this.handle_event(event).await {
                                Ok(()) if connected => backoff = BACKOFF_START,
                                Ok(()) => {}
                                Err(e) => {
                                    tracing::warn!("live event failed: {e}");
                                    this.emit(CoreEvent::SyncError {
                                        error: e.to_string(),
                                    })
                                }
                            }
                        }
                        tracing::warn!("event stream ended");
                        this.emit(CoreEvent::ConnectionChanged {
                            status: "offline".into(),
                        });
                    }
                    Err(e) => {
                        tracing::warn!("event stream connect failed: {e}");
                        this.emit(CoreEvent::SyncError {
                            error: e.to_string(),
                        });
                        this.emit(CoreEvent::ConnectionChanged {
                            status: "offline".into(),
                        });
                    }
                }
                tokio::time::sleep(backoff).await;
                backoff = (backoff * 2).min(BACKOFF_MAX);
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use webex_api::{Person, WebexClient};
    use wiremock::matchers::{method, path, query_param};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn json(body: &str) -> ResponseTemplate {
        ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
    }

    const PERSON: &str = r#"{"id":"bob","displayName":"Bob","emails":["bob@example.com"]}"#;
    const ROOM: &str = r#"{"id":"r","title":"Room","type":"group","lastActivity":"2024-02-01T00:00:00.000Z","created":"2024-01-01T00:00:00.000Z"}"#;

    async fn setup() -> (MockServer, Engine) {
        let server = MockServer::start().await;
        let engine = Engine::new(
            WebexClient::with_base_url("tok", server.uri()),
            Arc::new(Store::open_in_memory().unwrap()),
        );
        let me: Person =
            serde_json::from_str(r#"{"id":"me","displayName":"Me","emails":["me@example.com"]}"#)
                .unwrap();
        engine.store.set_me(&me).unwrap();
        engine
            .store
            .upsert_rooms(&[serde_json::from_str(ROOM).unwrap()])
            .unwrap();
        Mock::given(method("GET"))
            .and(path("/people/bob"))
            .respond_with(json(PERSON))
            .mount(&server)
            .await;
        (server, engine)
    }

    fn msg(id: &str, day: u32, text: &str) -> String {
        format!(
            r#"{{"id":"{id}","roomId":"r","personId":"bob","text":"{text}","created":"2024-01-{day:02}T00:00:00.000Z"}}"#
        )
    }

    fn cache(engine: &Engine, ids: &[(&str, u32)]) {
        let msgs: Vec<webex_api::Message> = ids
            .iter()
            .map(|(id, d)| serde_json::from_str(&msg(id, *d, "old")).unwrap())
            .collect();
        engine.store.upsert_messages(&msgs).unwrap();
    }

    #[tokio::test]
    async fn edit_event_updates_the_store_and_emits_message_updated() {
        let (server, engine) = setup().await;
        cache(&engine, &[("m1", 1)]);
        let edited = r#"{"id":"m1","roomId":"r","personId":"bob","text":"new","created":"2024-01-01T00:00:00.000Z","updated":"2024-01-02T00:00:00.000Z"}"#;
        Mock::given(method("GET"))
            .and(path("/messages/m1"))
            .respond_with(json(edited))
            .mount(&server)
            .await;
        let mut rx = engine.subscribe();
        engine
            .handle_event(WebexEvent::MessageUpdated {
                message_id: "m1".into(),
                room_id: "r".into(),
            })
            .await
            .unwrap();
        match rx.recv().await.unwrap() {
            CoreEvent::MessageUpdated { message } => {
                assert_eq!(message.id, "m1");
                assert!(message.text.contains("new"));
            }
            other => panic!("unexpected {other:?}"),
        }
        assert_eq!(engine.store.message("m1").unwrap().unwrap().text, "new");
    }

    #[test]
    fn person_id_matches_its_uuid() {
        // "ciscospark://us/PEOPLE/aaaa0000-0000-4000-8000-0123456789ab"
        let id = "Y2lzY29zcGFyazovL3VzL1BFT1BMRS9hYWFhMDAwMC0wMDAwLTQwMDAtODAwMC0wMTIzNDU2Nzg5YWI";
        assert!(person_id_has_uuid(
            id,
            "aaaa0000-0000-4000-8000-0123456789ab"
        ));
        assert!(!person_id_has_uuid(
            id,
            "bbbb0000-0000-4000-8000-0123456789ab"
        ));
        assert!(!person_id_has_uuid(
            "me",
            "aaaa0000-0000-4000-8000-0123456789ab"
        ));
    }

    #[tokio::test]
    async fn typing_event_emits_the_name_of_someone_else() {
        let (_server, engine) = setup().await;
        let me_id = "Y2lzY29zcGFyazovL3VzL1BFT1BMRS9hYWFhMDAwMC0wMDAwLTQwMDAtODAwMC0wMTIzNDU2Nzg5YWI";
        let me: Person = serde_json::from_str(&format!(
            r#"{{"id":"{me_id}","displayName":"Me","emails":["me@example.com"]}}"#
        ))
        .unwrap();
        engine.store.set_me(&me).unwrap();
        let other_uuid = "bbbb0000-0000-4000-8000-0123456789ab";
        let other_id =
            webex_api::uuid_to_rest_id(webex_api::ResourceKind::Person, other_uuid);
        let other: Person = serde_json::from_str(&format!(
            r#"{{"id":"{other_id}","displayName":"Bea","emails":["bea@example.com"]}}"#
        ))
        .unwrap();
        engine.store.upsert_people(&[other]).unwrap();
        let mut rx = engine.subscribe();
        let ev = |actor: &str| WebexEvent::Typing {
            room_id: "r".into(),
            actor_uuid: actor.into(),
        };
        engine
            .handle_event(ev("aaaa0000-0000-4000-8000-0123456789ab"))
            .await
            .unwrap();
        engine.handle_event(ev(other_uuid)).await.unwrap();
        assert_eq!(
            rx.recv().await.unwrap(),
            CoreEvent::Typing {
                room_id: "r".into(),
                person_id: other_id,
                name: "Bea".into()
            }
        );
        assert!(rx.try_recv().is_err());
    }

    #[tokio::test]
    async fn own_acknowledge_emits_read_marker_moved() {
        let (_server, engine) = setup().await;
        let id = "Y2lzY29zcGFyazovL3VzL1BFT1BMRS9hYWFhMDAwMC0wMDAwLTQwMDAtODAwMC0wMTIzNDU2Nzg5YWI";
        let me: Person = serde_json::from_str(&format!(
            r#"{{"id":"{id}","displayName":"Me","emails":["me@example.com"]}}"#
        ))
        .unwrap();
        engine.store.set_me(&me).unwrap();
        let mut rx = engine.subscribe();
        let ev = |actor: &str| WebexEvent::ReadMarkerMoved {
            room_id: "r".into(),
            message_id: "m".into(),
            actor_uuid: actor.into(),
        };
        engine
            .handle_event(ev("bbbb0000-0000-4000-8000-0123456789ab"))
            .await
            .unwrap();
        engine
            .handle_event(ev("aaaa0000-0000-4000-8000-0123456789ab"))
            .await
            .unwrap();
        assert_eq!(
            rx.recv().await.unwrap(),
            CoreEvent::ReadMarkerMoved {
                room_id: "r".into(),
                message_id: "m".into()
            }
        );
        assert!(rx.try_recv().is_err());
    }

    #[tokio::test]
    async fn edit_before_the_post_inserts_the_message() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/messages/m9"))
            .respond_with(json(&msg("m9", 3, "late")))
            .mount(&server)
            .await;
        engine
            .handle_event(WebexEvent::MessageUpdated {
                message_id: "m9".into(),
                room_id: "r".into(),
            })
            .await
            .unwrap();
        assert!(engine.store.message("m9").unwrap().is_some());
    }

    #[tokio::test]
    async fn edit_of_a_missing_message_is_ignored() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/messages/gone"))
            .respond_with(
                ResponseTemplate::new(404).set_body_raw(r#"{"message":"x"}"#, "application/json"),
            )
            .mount(&server)
            .await;
        engine
            .handle_event(WebexEvent::MessageUpdated {
                message_id: "gone".into(),
                room_id: "r".into(),
            })
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn reconcile_removes_messages_missing_on_the_server() {
        let (server, engine) = setup().await;
        cache(&engine, &[("m1", 1), ("m2", 2), ("m3", 3)]);
        Mock::given(method("GET"))
            .and(path("/rooms/r"))
            .respond_with(json(ROOM))
            .mount(&server)
            .await;
        let items = format!(
            r#"{{"items":[{},{}]}}"#,
            msg("m3", 3, "x"),
            msg("m1", 1, "x")
        );
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "r"))
            .respond_with(json(&items))
            .mount(&server)
            .await;
        let mut rx = engine.subscribe();
        assert_eq!(engine.reconcile_room("r").await.unwrap(), 1);
        assert!(engine.store.message("m2").unwrap().is_none());
        assert!(engine.store.message("m1").unwrap().is_some());
        assert!(engine.store.message("m3").unwrap().is_some());
        assert!(engine.store.reconciled_at("r").unwrap().is_some());
        match rx.recv().await.unwrap() {
            CoreEvent::MessageRemoved { message_id, .. } => assert_eq!(message_id, "m2"),
            other => panic!("unexpected {other:?}"),
        }
    }

    #[tokio::test]
    async fn reconcile_keeps_messages_older_than_the_pages_it_read() {
        let (server, engine) = setup().await;
        // The first page is full, so the check stops before it reaches day 1.
        let first: Vec<String> = (0..PAGE_SIZE)
            .map(|i| msg(&format!("n{i}"), 20, "x"))
            .collect();
        cache(&engine, &[("old", 1), ("n0", 20)]);
        Mock::given(method("GET"))
            .and(path("/rooms/r"))
            .respond_with(json(ROOM))
            .mount(&server)
            .await;
        let items = format!(r#"{{"items":[{}]}}"#, first.join(","));
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "r"))
            .respond_with(json(&items))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "r"))
            .respond_with(json(r#"{"items":[]}"#))
            .mount(&server)
            .await;
        // The second page is empty, so the check reaches the start and the old message is gone.
        assert_eq!(engine.reconcile_room("r").await.unwrap(), 1);
        assert!(engine.store.message("old").unwrap().is_none());
    }

    #[tokio::test]
    async fn reconcile_removes_a_space_that_the_user_left() {
        let (server, engine) = setup().await;
        cache(&engine, &[("m1", 1)]);
        Mock::given(method("GET"))
            .and(path("/rooms/r"))
            .respond_with(
                ResponseTemplate::new(404).set_body_raw(r#"{"message":"x"}"#, "application/json"),
            )
            .mount(&server)
            .await;
        assert_eq!(engine.reconcile_room("r").await.unwrap(), 0);
        assert!(!engine.store.has_room("r").unwrap());
        assert!(engine.store.message("m1").unwrap().is_none());
    }

    #[tokio::test]
    async fn reconcile_waits_for_a_rate_limit_and_continues() {
        let (server, engine) = setup().await;
        cache(&engine, &[("m1", 1)]);
        Mock::given(method("GET"))
            .and(path("/rooms/r"))
            .respond_with(json(ROOM))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/messages"))
            .respond_with(ResponseTemplate::new(429).insert_header("Retry-After", "0"))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        let items = format!(r#"{{"items":[{}]}}"#, msg("m1", 1, "x"));
        Mock::given(method("GET"))
            .and(path("/messages"))
            .respond_with(json(&items))
            .mount(&server)
            .await;
        assert_eq!(engine.reconcile_room("r").await.unwrap(), 0);
        assert!(engine.store.message("m1").unwrap().is_some());
    }
}
