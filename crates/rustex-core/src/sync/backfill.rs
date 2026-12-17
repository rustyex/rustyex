//! History backfill. Pages back through every room until its first message is cached, then
//! looks up the names of the files. It sends about two requests per second.

use super::{CoreEvent, Engine};
use crate::error::{Error, Result};
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::task::JoinHandle;

/// Time that the worker leaves to the first sync after it starts.
const START_DELAY: Duration = Duration::from_secs(20);
/// Pause between two requests. Two requests per second at most.
const STEP_PAUSE: Duration = Duration::from_millis(500);
/// Pause when there is nothing to do.
const IDLE_PAUSE: Duration = Duration::from_secs(60);
/// Pause after a failed request that is not tied to a room.
const ERROR_PAUSE: Duration = Duration::from_secs(30);
/// Least pause after HTTP 429.
const RATE_PAUSE: Duration = Duration::from_secs(300);

/// The one worker of the process. The number identifies the engine that it works for.
static WORKER: Mutex<Option<(usize, JoinHandle<()>)>> = Mutex::new(None);

/// What one step of the worker did.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Step {
    /// A request ran.
    Worked,
    /// Nothing is left to do, or the backfill is off.
    Idle,
}

fn is_disk_full(e: &Error) -> bool {
    matches!(e, Error::Db(rusqlite::Error::SqliteFailure(f, _)) if f.code == rusqlite::ErrorCode::DiskFull)
}

/// HTTP statuses that mean the room is gone or closed to me. The room counts as done.
fn is_room_gone(e: &Error) -> bool {
    matches!(
        e,
        Error::Api(webex_api::Error::Api {
            status: 403 | 404 | 410,
            ..
        })
    )
}

impl Engine {
    /// Starts the backfill worker for this engine when it does not run yet. It replaces the
    /// worker of an older engine, for example after a new login.
    pub fn ensure_backfill(self: &Arc<Self>) {
        let id = Arc::as_ptr(self) as usize;
        let mut slot = WORKER.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((owner, handle)) = slot.as_ref()
            && *owner == id
            && !handle.is_finished()
        {
            return;
        }
        if let Some((_, old)) = slot.take() {
            old.abort();
        }
        let this = Arc::clone(self);
        *slot = Some((
            id,
            tokio::spawn(async move { this.run_backfill(START_DELAY, STEP_PAUSE).await }),
        ));
    }

    /// True while the worker of this engine runs.
    pub fn backfill_running(self: &Arc<Self>) -> bool {
        let id = Arc::as_ptr(self) as usize;
        let slot = WORKER.lock().unwrap_or_else(|e| e.into_inner());
        slot.as_ref()
            .is_some_and(|(owner, handle)| *owner == id && !handle.is_finished())
    }

    /// The loop of the worker. It ends on an expired token or a full disk.
    pub(super) async fn run_backfill(&self, start_delay: Duration, pause: Duration) {
        tokio::time::sleep(start_delay).await;
        let mut skip = HashSet::new();
        loop {
            let wait = match self.backfill_step(&mut skip).await {
                Ok(Step::Worked) => pause,
                Ok(Step::Idle) => IDLE_PAUSE,
                Err(Error::Api(webex_api::Error::RateLimited { retry_after_secs })) => {
                    tracing::info!("backfill waits after HTTP 429");
                    Duration::from_secs(retry_after_secs).max(RATE_PAUSE)
                }
                Err(Error::Api(webex_api::Error::Unauthorized)) => return,
                Err(e) if is_disk_full(&e) => {
                    let _ = self.store.set_backfill_enabled(false);
                    self.emit(CoreEvent::SyncError {
                        error: "Indexing stopped because the disk is full.".into(),
                    });
                    return;
                }
                Err(e) => {
                    tracing::warn!("backfill step failed: {e}");
                    ERROR_PAUSE
                }
            };
            tokio::time::sleep(wait).await;
        }
    }

    /// Runs one request. Fetches an older page of the next room, or looks up one file name.
    /// A room whose request failed for another reason than HTTP 429 or 401 goes to `skip` and is
    /// not tried again until the worker restarts.
    pub(super) async fn backfill_step(&self, skip: &mut HashSet<String>) -> Result<Step> {
        if !self.store.backfill_enabled()? {
            return Ok(Step::Idle);
        }
        let next = self
            .store
            .rooms_to_backfill()?
            .into_iter()
            .find(|id| !skip.contains(id));
        if let Some(room_id) = next {
            match self.backfill_room_page(&room_id).await {
                Ok(()) => {}
                Err(Error::Api(webex_api::Error::RateLimited { retry_after_secs })) => {
                    return Err(Error::Api(webex_api::Error::RateLimited {
                        retry_after_secs,
                    }));
                }
                Err(e @ Error::Api(webex_api::Error::Unauthorized)) => return Err(e),
                Err(e) if is_disk_full(&e) => return Err(e),
                Err(e) if is_room_gone(&e) => self.store.mark_backfill_done(&room_id)?,
                Err(e) => {
                    tracing::warn!("backfill of room {room_id} failed: {e}");
                    skip.insert(room_id);
                }
            }
            return Ok(Step::Worked);
        }
        if let Some(url) = self.store.files_to_name(1)?.into_iter().next() {
            match self.client.file_info(&url).await {
                Ok(meta) => self.store.set_file_meta(&url, &meta)?,
                Err(webex_api::Error::RateLimited { retry_after_secs }) => {
                    return Err(webex_api::Error::RateLimited { retry_after_secs }.into());
                }
                Err(webex_api::Error::Unauthorized) => {
                    return Err(webex_api::Error::Unauthorized.into());
                }
                Err(e) => {
                    tracing::debug!("no file name for {url}: {e}");
                    self.store.mark_file_checked(&url)?;
                }
            }
            return Ok(Step::Worked);
        }
        Ok(Step::Idle)
    }

    /// Fetches the page before the oldest cached message of a room. An empty page, or a page
    /// that reaches no further back, marks the room as done.
    async fn backfill_room_page(&self, room_id: &str) -> Result<()> {
        let before = self.store.oldest_message_time(room_id)?;
        let page = self.fetch_room_page(room_id, before).await?;
        let oldest = page.iter().map(|m| m.created).min();
        let progress = match (oldest, before) {
            (None, _) => false,
            (Some(o), Some(b)) => o < b,
            (Some(_), None) => true,
        };
        if !progress {
            self.store.mark_backfill_done(room_id)?;
        }
        Ok(())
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

    fn msg_json(id: &str, room: &str, at: &str, files: &str) -> String {
        format!(
            r#"{{"id":"{id}","roomId":"{room}","personId":"bob","text":"hello {id}","files":{files},"created":"{at}"}}"#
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
        let bob: Person = serde_json::from_str(
            r#"{"id":"bob","displayName":"Bob","emails":["bob@example.com"]}"#,
        )
        .unwrap();
        engine.store.upsert_people(&[bob]).unwrap();
        let rooms: Vec<webex_api::Room> = ["a", "b"]
            .iter()
            .enumerate()
            .map(|(i, id)| {
                serde_json::from_str(&format!(
                    r#"{{"id":"{id}","title":"Room {id}","type":"group","isLocked":false,"lastActivity":"2024-0{}-01T00:00:00.000Z","created":"2024-01-01T00:00:00.000Z"}}"#,
                    i + 1
                ))
                .unwrap()
            })
            .collect();
        engine.store.upsert_rooms(&rooms).unwrap();
        (server, engine)
    }

    #[tokio::test]
    async fn backfill_pages_back_and_stops_at_an_empty_page() {
        let (server, engine) = setup().await;
        // Room b is newer, so it comes first. Its first page has two messages, the next page is empty.
        let page = format!(
            r#"{{"items":[{},{}]}}"#,
            msg_json("b2", "b", "2024-02-02T00:00:00.000Z", "[]"),
            msg_json(
                "b1",
                "b",
                "2024-02-01T00:00:00.000Z",
                r#"["PLACEHOLDER/files/1"]"#
            )
            .replace("PLACEHOLDER", &server.uri())
        );
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "b"))
            .respond_with(json(&page))
            .up_to_n_times(1)
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "b"))
            .respond_with(json(r#"{"items":[]}"#))
            .expect(1)
            .mount(&server)
            .await;
        // Room a answers 404, so it counts as done at once.
        Mock::given(method("GET"))
            .and(path("/messages"))
            .and(query_param("roomId", "a"))
            .respond_with(
                ResponseTemplate::new(404)
                    .set_body_raw(r#"{"message":"gone"}"#, "application/json"),
            )
            .expect(1)
            .mount(&server)
            .await;

        let mut skip = HashSet::new();
        for _ in 0..3 {
            assert_eq!(engine.backfill_step(&mut skip).await.unwrap(), Step::Worked);
        }
        assert!(engine.store.rooms_to_backfill().unwrap().is_empty());
        assert_eq!(engine.store.index_status().unwrap().messages, 2);
        assert!(skip.is_empty());
    }

    #[tokio::test]
    async fn backfill_names_files_after_the_rooms() {
        let (server, engine) = setup().await;
        engine.store.mark_backfill_done("a").unwrap();
        engine.store.mark_backfill_done("b").unwrap();
        let url = format!("{}/contents/f1", server.uri());
        let m: webex_api::Message = serde_json::from_str(&msg_json(
            "m1",
            "a",
            "2024-01-05T00:00:00.000Z",
            &format!(r#"["{url}"]"#),
        ))
        .unwrap();
        engine.store.upsert_messages(&[m]).unwrap();
        Mock::given(method("HEAD"))
            .and(path("/contents/f1"))
            .respond_with(
                ResponseTemplate::new(200)
                    .insert_header(
                        "Content-Disposition",
                        "attachment; filename=\"Budget 2024.xlsx\"",
                    )
                    .insert_header("Content-Type", "application/vnd.ms-excel"),
            )
            .expect(1)
            .mount(&server)
            .await;

        let mut skip = HashSet::new();
        assert_eq!(engine.backfill_step(&mut skip).await.unwrap(), Step::Worked);
        assert_eq!(engine.backfill_step(&mut skip).await.unwrap(), Step::Idle);
        let hits = engine.store.search_files("budget", None, 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "Budget 2024.xlsx");
    }

    #[tokio::test]
    async fn backfill_does_nothing_when_switched_off() {
        let (server, engine) = setup().await;
        engine.store.set_backfill_enabled(false).unwrap();
        Mock::given(method("GET"))
            .and(path("/messages"))
            .respond_with(json(r#"{"items":[]}"#))
            .expect(0)
            .mount(&server)
            .await;
        assert_eq!(
            engine.backfill_step(&mut HashSet::new()).await.unwrap(),
            Step::Idle
        );
    }

    #[tokio::test]
    async fn rate_limit_ends_the_step_with_an_error() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/messages"))
            .respond_with(ResponseTemplate::new(429).insert_header("Retry-After", "1000"))
            .mount(&server)
            .await;
        let err = engine.backfill_step(&mut HashSet::new()).await.unwrap_err();
        assert!(matches!(
            err,
            Error::Api(webex_api::Error::RateLimited { .. })
        ));
    }
}
