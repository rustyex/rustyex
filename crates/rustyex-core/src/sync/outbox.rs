//! Outbox worker. It sends queued and scheduled messages in order and keeps them when offline.

use super::{CoreEvent, Engine};
use crate::error::{Error, Result};
use crate::store::OutboxView;
use chrono::{DateTime, Utc};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::Duration;
use tokio::sync::Notify;
use webex_api::Attachment;

/// The largest file that rustyex accepts for the outbox. The Webex limit is unconfirmed.
pub const MAX_FILE_BYTES: usize = 100 * 1024 * 1024;
/// A scheduled message is late when it goes out more than this long after its due time.
const LATE_AFTER_MS: i64 = 60_000;
const IDLE_WAIT: Duration = Duration::from_secs(30);
const OFFLINE_START: Duration = Duration::from_secs(5);
const OFFLINE_MAX: Duration = Duration::from_secs(60);

static WAKE: OnceLock<Notify> = OnceLock::new();
static WORKER: Mutex<Option<Weak<Engine>>> = Mutex::new(None);

fn wake() -> &'static Notify {
    WAKE.get_or_init(Notify::new)
}

/// What one pass over the outbox found.
#[derive(Debug, PartialEq)]
pub enum Pass {
    /// Nothing is due. The worker can sleep this long.
    Idle(Duration),
    /// A send failed because of the network. The item stays queued.
    Offline,
}

/// True when a retry later can work. HTTP 400 and 403 are final.
fn is_transient(e: &Error) -> bool {
    match e {
        Error::Api(webex_api::Error::Http(_))
        | Error::Api(webex_api::Error::RateLimited { .. })
        | Error::Api(webex_api::Error::Unauthorized)
        | Error::Api(webex_api::Error::WebSocket(_))
        | Error::Io(_) => true,
        Error::Api(webex_api::Error::Api { status, .. }) => {
            *status == 0 || *status == 408 || *status >= 500
        }
        _ => false,
    }
}

/// A file name that is safe inside the outbox folder.
fn safe_name(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let s = s.trim().trim_start_matches('.').to_string();
    if s.is_empty() { "file".into() } else { s }
}

fn remove_file_and_empty_dir(path: &str) {
    let p = Path::new(path);
    let _ = std::fs::remove_file(p);
    if let Some(dir) = p.parent() {
        // Only succeeds when the folder is empty.
        let _ = std::fs::remove_dir(dir);
    }
}

impl Engine {
    /// Stores a message in the outbox and wakes the worker. `dir` is the outbox folder in the app data
    /// folder. The files are copied there until they are sent. Without `due_at` the message goes out now.
    pub async fn queue_message(
        &self,
        dir: &Path,
        room_id: &str,
        parent_id: Option<&str>,
        markdown: &str,
        files: Vec<Attachment>,
        due_at: Option<DateTime<Utc>>,
    ) -> Result<OutboxView> {
        if markdown.trim().is_empty() && files.is_empty() {
            return Err(Error::Message("The message is empty.".into()));
        }
        if let Some(big) = files.iter().find(|f| f.bytes.len() > MAX_FILE_BYTES) {
            return Err(Error::Message(format!(
                "{} is larger than 100 MB.",
                big.file_name
            )));
        }
        let id = format!("ob-{}", uuid_like());
        let folder: PathBuf = dir.join(&id);
        let mut stored = Vec::new();
        for (n, f) in files.into_iter().enumerate() {
            tokio::fs::create_dir_all(&folder).await?;
            let path = folder.join(format!("{n}_{}", safe_name(&f.file_name)));
            if let Err(e) = tokio::fs::write(&path, &f.bytes).await {
                let _ = tokio::fs::remove_dir_all(&folder).await;
                return Err(e.into());
            }
            stored.push((
                f.file_name,
                f.mime_type,
                path.to_string_lossy().into_owned(),
            ));
        }
        let added = self.store.outbox_add(
            &id,
            room_id,
            parent_id,
            markdown,
            &stored,
            due_at,
            Utc::now(),
        );
        let view = match added {
            Ok(v) => v,
            Err(e) => {
                let _ = tokio::fs::remove_dir_all(&folder).await;
                return Err(e);
            }
        };
        self.emit(CoreEvent::OutboxChanged);
        wake().notify_one();
        Ok(view)
    }

    /// All unsent messages in send order.
    pub fn outbox(&self) -> Result<Vec<OutboxView>> {
        Ok(self.store.outbox_list()?.iter().map(|i| i.view()).collect())
    }

    /// Removes an unsent message and its file copies.
    pub fn cancel_outbox(&self, id: &str) -> Result<()> {
        if let Some(item) = self.store.outbox_get(id)? {
            self.store.outbox_delete(id)?;
            for f in &item.files {
                remove_file_and_empty_dir(&f.path);
            }
            self.emit(CoreEvent::OutboxChanged);
        }
        Ok(())
    }

    /// Makes a scheduled or failed message due now. Used by "Send now" and "Retry".
    pub fn send_outbox_now(&self, id: &str) -> Result<()> {
        if !self.store.outbox_send_now(id)? {
            return Err(Error::Message("This message is not in the outbox.".into()));
        }
        self.emit(CoreEvent::OutboxChanged);
        wake().notify_one();
        Ok(())
    }

    /// Starts the background worker once per engine. A second call does nothing.
    pub fn ensure_outbox_worker(self: &Arc<Self>) {
        let mut slot = WORKER.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(current) = slot.as_ref().and_then(Weak::upgrade)
            && Arc::ptr_eq(&current, self)
        {
            return;
        }
        *slot = Some(Arc::downgrade(self));
        drop(slot);
        let weak = Arc::downgrade(self);
        let _ = self.store.outbox_recover();
        tokio::spawn(async move {
            let mut backoff = OFFLINE_START;
            loop {
                let Some(engine) = weak.upgrade() else { break };
                let wait = match engine.process_outbox().await {
                    Ok(Pass::Idle(d)) => {
                        backoff = OFFLINE_START;
                        d
                    }
                    Ok(Pass::Offline) => {
                        let d = backoff;
                        backoff = (backoff * 2).min(OFFLINE_MAX);
                        d
                    }
                    Err(e) => {
                        tracing::warn!("outbox pass failed: {e}");
                        OFFLINE_MAX
                    }
                };
                drop(engine);
                tokio::select! {
                    _ = tokio::time::sleep(wait) => {}
                    _ = wake().notified() => { backoff = OFFLINE_START; }
                }
            }
        });
    }

    /// Sends every message that is due, oldest first. Stops at the first network error.
    pub async fn process_outbox(&self) -> Result<Pass> {
        loop {
            let now = Utc::now();
            let Some(item) = self.store.outbox_next_due(now)? else {
                let wait = match self.store.outbox_next_wake(now)? {
                    Some(t) => (t - now).to_std().unwrap_or_default().min(IDLE_WAIT),
                    None => IDLE_WAIT,
                };
                return Ok(Pass::Idle(wait));
            };
            if item
                .due_at
                .is_some_and(|d| (now - d).num_milliseconds() > LATE_AFTER_MS)
            {
                self.store.outbox_mark_late(&item.id)?;
            }
            self.store.outbox_set_state(&item.id, "sending", None)?;
            let files: Vec<(String, String, String)> = item
                .files
                .iter()
                .map(|f| (f.file_name.clone(), f.mime_type.clone(), f.path.clone()))
                .collect();
            self.emit(CoreEvent::OutboxChanged);
            match self
                .send_outbox_item(
                    &item.id,
                    &item.room_id,
                    item.parent_id.as_deref(),
                    &item.markdown,
                    files,
                )
                .await
            {
                Ok(()) => {
                    self.store.outbox_delete(&item.id)?;
                    self.emit(CoreEvent::OutboxChanged);
                    self.emit(CoreEvent::RoomsChanged);
                }
                Err(e) if is_transient(&e) => {
                    tracing::info!("outbox send waits for the network: {e}");
                    self.store.outbox_set_state(&item.id, "queued", None)?;
                    self.emit(CoreEvent::OutboxChanged);
                    return Ok(Pass::Offline);
                }
                Err(e) => {
                    tracing::warn!("outbox send failed: {e}");
                    self.store
                        .outbox_set_state(&item.id, "failed", Some(&e.to_string()))?;
                    self.emit(CoreEvent::OutboxChanged);
                }
            }
        }
    }

    /// Posts the text with the first file and one message per further file. After each post it saves
    /// what is left, so a retry never sends a part twice.
    async fn send_outbox_item(
        &self,
        id: &str,
        room_id: &str,
        parent_id: Option<&str>,
        markdown: &str,
        mut files: Vec<(String, String, String)>,
    ) -> Result<()> {
        let mut markdown = markdown.to_string();
        if files.is_empty() {
            self.send(room_id, parent_id, &markdown).await?;
            return Ok(());
        }
        while !files.is_empty() {
            let (file_name, mime_type, path) = files[0].clone();
            let bytes = tokio::fs::read(&path)
                .await
                .map_err(|e| Error::Message(format!("The file {file_name} is missing: {e}")))?;
            let att = Attachment {
                file_name,
                mime_type,
                bytes,
            };
            self.send_file(room_id, parent_id, &markdown, att).await?;
            remove_file_and_empty_dir(&path);
            files.remove(0);
            markdown.clear();
            self.store.outbox_set_rest(id, &markdown, &files)?;
        }
        Ok(())
    }
}

/// A unique id without an extra crate. Time in nanoseconds plus a counter.
fn uuid_like() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let t = Utc::now().timestamp_nanos_opt().unwrap_or_default();
    format!("{t:x}-{:x}", N.fetch_add(1, Ordering::Relaxed))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use serde_json::Value;
    use webex_api::{Person, WebexClient};
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    async fn setup() -> (MockServer, Engine, PathBuf) {
        let server = MockServer::start().await;
        let engine = Engine::new(
            WebexClient::with_base_url("tok", server.uri()),
            Arc::new(Store::open_in_memory().unwrap()),
        );
        let me: Person =
            serde_json::from_str(r#"{"id":"me","displayName":"Me","emails":["me@example.com"]}"#)
                .unwrap();
        engine.store.set_me(&me).unwrap();
        let dir = std::env::temp_dir().join(format!("rustyex-outbox-{}", uuid_like()));
        (server, engine, dir)
    }

    fn sent(id: &str, text: &str) -> ResponseTemplate {
        let body = format!(
            r#"{{"id":"{id}","roomId":"r","personId":"me","text":"{text}","created":"2030-01-01T00:00:00.000Z"}}"#
        );
        ResponseTemplate::new(200).set_body_raw(body, "application/json")
    }

    #[tokio::test]
    async fn queue_sends_in_order_after_a_reconnect() {
        let (server, engine, dir) = setup().await;
        // The network is down for the first request.
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(ResponseTemplate::new(503))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(sent("m1", "one"))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(sent("m2", "two"))
            .mount(&server)
            .await;
        engine
            .queue_message(&dir, "r", None, "one", vec![], None)
            .await
            .unwrap();
        engine
            .queue_message(&dir, "r", None, "two", vec![], None)
            .await
            .unwrap();

        assert_eq!(engine.process_outbox().await.unwrap(), Pass::Offline);
        let left = engine.outbox().unwrap();
        assert_eq!(
            left.iter().map(|i| i.state.as_str()).collect::<Vec<_>>(),
            ["queued", "queued"]
        );

        assert!(matches!(
            engine.process_outbox().await.unwrap(),
            Pass::Idle(_)
        ));
        assert!(engine.outbox().unwrap().is_empty());
        let bodies: Vec<Value> = server
            .received_requests()
            .await
            .unwrap()
            .iter()
            .map(|r| serde_json::from_slice(&r.body).unwrap())
            .collect();
        let texts: Vec<&str> = bodies
            .iter()
            .map(|b| b["markdown"].as_str().unwrap())
            .collect();
        assert_eq!(texts, ["one", "one", "two"]);
        assert!(engine.store.message("m1").unwrap().is_some());
        assert!(engine.store.message("m2").unwrap().is_some());
    }

    #[tokio::test]
    async fn http_403_keeps_the_item_as_failed_until_retry() {
        let (server, engine, dir) = setup().await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(
                ResponseTemplate::new(403)
                    .set_body_raw(r#"{"message":"No access"}"#, "application/json"),
            )
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(sent("m1", "hi"))
            .mount(&server)
            .await;
        let view = engine
            .queue_message(&dir, "r", None, "hi", vec![], None)
            .await
            .unwrap();
        assert!(matches!(
            engine.process_outbox().await.unwrap(),
            Pass::Idle(_)
        ));
        let items = engine.outbox().unwrap();
        assert_eq!(items[0].state, "failed");
        assert!(items[0].error.as_deref().unwrap().contains("No access"));
        engine.send_outbox_now(view.id.as_str()).unwrap();
        engine.process_outbox().await.unwrap();
        assert!(engine.outbox().unwrap().is_empty());
    }

    #[tokio::test]
    async fn scheduled_items_wait_and_cancel_removes_files() {
        let (_server, engine, dir) = setup().await;
        let file = Attachment {
            file_name: "a b.txt".into(),
            mime_type: "text/plain".into(),
            bytes: b"x".to_vec(),
        };
        let due = Utc::now() + chrono::Duration::hours(1);
        let view = engine
            .queue_message(&dir, "r", None, "later", vec![file], Some(due))
            .await
            .unwrap();
        assert_eq!(view.state, "scheduled");
        let id = view.id.clone();
        assert!(matches!(
            engine.process_outbox().await.unwrap(),
            Pass::Idle(_)
        ));
        assert_eq!(engine.outbox().unwrap().len(), 1);
        let path = engine.store.outbox_get(&id).unwrap().unwrap().files[0]
            .path
            .clone();
        assert!(Path::new(&path).exists());
        engine.cancel_outbox(&id).unwrap();
        assert!(engine.outbox().unwrap().is_empty());
        assert!(!Path::new(&path).exists());
    }

    #[tokio::test]
    async fn several_files_go_out_as_separate_messages_and_big_files_are_rejected() {
        let (server, engine, dir) = setup().await;
        Mock::given(method("POST"))
            .and(path("/messages"))
            .respond_with(sent("m1", "x"))
            .mount(&server)
            .await;
        let f = |n: &str| Attachment {
            file_name: n.into(),
            mime_type: "text/plain".into(),
            bytes: b"data".to_vec(),
        };
        engine
            .queue_message(
                &dir,
                "r",
                None,
                "caption",
                vec![f("a.txt"), f("b.txt")],
                None,
            )
            .await
            .unwrap();
        engine.process_outbox().await.unwrap();
        assert!(engine.outbox().unwrap().is_empty());
        assert_eq!(server.received_requests().await.unwrap().len(), 2);
        assert!(!dir.join("nothing").exists());

        let big = Attachment {
            file_name: "big.bin".into(),
            mime_type: "application/octet-stream".into(),
            bytes: vec![0; MAX_FILE_BYTES + 1],
        };
        assert!(
            engine
                .queue_message(&dir, "r", None, "", vec![big], None)
                .await
                .is_err()
        );
        assert!(
            engine
                .queue_message(&dir, "r", None, "  ", vec![], None)
                .await
                .is_err()
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
