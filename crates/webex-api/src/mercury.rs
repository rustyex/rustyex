//! Mercury websocket: device registration, authentication, acks and reconnect.
//!
//! The protocol was taken from two sources.
//! - The crate `webex` 0.10 (device registration body, authorization message, event shape).
//! - The open source webex-js-sdk, package internal-plugin-mercury (ack message, ping message,
//!   wait for `mercury.buffer_state` or `mercury.registration_status` after authorization).

use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio_tungstenite::tungstenite::Message as WsMessage;
use tokio_tungstenite::{Connector, connect_async_tls_with_config};

use crate::error::{Error, Result};
use crate::events::WebexEvent;
use crate::ids::{ResourceKind, uuid_to_rest_id};

pub const DEFAULT_WDM_URL: &str = "https://wdm-a.wbx2.com/wdm/api/v1/devices";

const PING_INTERVAL: Duration = Duration::from_secs(15);
const READ_TIMEOUT: Duration = Duration::from_secs(45);
const AUTH_TIMEOUT: Duration = Duration::from_secs(5);
const BACKOFF_START: Duration = Duration::from_secs(1);
const BACKOFF_MAX: Duration = Duration::from_secs(60);

/// Body for POST /devices. Values follow the crate `webex` 0.10.
pub(crate) fn device_body() -> Value {
    json!({
        "deviceName": "rustyex",
        "deviceType": "DESKTOP",
        "localizedModel": "rust",
        "model": "rustyex",
        "name": "rustyex",
        "systemName": "rustyex",
        "systemVersion": env!("CARGO_PKG_VERSION"),
    })
}

/// True when the object of the activity is a message and not a room.
fn is_message_object(activity: &Value) -> bool {
    matches!(
        activity
            .pointer("/object/objectType")
            .and_then(Value::as_str),
        Some("comment" | "content")
    )
}

/// Maps a typing frame. The frame shape is unconfirmed against the real service.
/// The actor can sit in `actor.id`, `actor.entryUUID` or `actorId`. The space is `conversationId`.
fn map_typing(data: &Value) -> Option<WebexEvent> {
    let room = data
        .get("conversationId")
        .or_else(|| data.pointer("/conversation/id"))?
        .as_str()?;
    let actor = data
        .pointer("/actor/entryUUID")
        .or_else(|| data.pointer("/actor/id"))
        .or_else(|| data.get("actorId"))?
        .as_str()?;
    Some(WebexEvent::Typing {
        room_id: uuid_to_rest_id(ResourceKind::Room, room),
        actor_uuid: actor.to_string(),
    })
}

/// Maps one Mercury message to an event. Only ids are read.
/// Returns `None` for messages that are not relevant.
pub(crate) fn map_message(msg: &Value) -> Option<WebexEvent> {
    let data = msg.get("data")?;
    let event_type = data.get("eventType")?.as_str()?;
    if event_type == "status.start_typing" {
        return map_typing(data);
    }
    if event_type != "conversation.activity" {
        return None;
    }
    let activity = data.get("activity")?;
    let verb = activity.get("verb")?.as_str()?;
    let target_id = activity
        .pointer("/target/id")
        .and_then(Value::as_str)
        .or_else(|| data.get("conversationId").and_then(Value::as_str));
    let room_id = || target_id.map(|id| uuid_to_rest_id(ResourceKind::Room, id));
    match verb {
        // "share" is a post with a file.
        "post" | "share" => {
            let id = activity.get("id")?.as_str()?;
            Some(WebexEvent::MessageCreated {
                message_id: uuid_to_rest_id(ResourceKind::Message, id),
                room_id: room_id()?,
            })
        }
        "delete" => {
            // TODO: The reference crate reads the target for deleted messages. We read the id of
            // the deleted object first and fall back to the id of the activity. Verify with a
            // real delete event.
            let id = activity
                .pointer("/object/id")
                .and_then(Value::as_str)
                .or_else(|| activity.get("id").and_then(Value::as_str))?;
            Some(WebexEvent::MessageDeleted {
                message_id: uuid_to_rest_id(ResourceKind::Message, id),
                room_id: room_id()?,
            })
        }
        // Someone read a space. The object is the last seen activity.
        "acknowledge" => {
            let id = activity.pointer("/object/id")?.as_str()?;
            let actor = activity
                .pointer("/actor/entryUUID")
                .or_else(|| activity.pointer("/actor/id"))?
                .as_str()?;
            Some(WebexEvent::ReadMarkerMoved {
                room_id: room_id()?,
                message_id: uuid_to_rest_id(ResourceKind::Message, id),
                actor_uuid: actor.to_string(),
            })
        }
        // An edit is an "update" activity whose object is the message. Other "update" activities
        // change the room. The object type of an edit is unconfirmed. Check it with a real frame.
        "update" if is_message_object(activity) => {
            let id = activity.pointer("/object/id")?.as_str()?;
            Some(WebexEvent::MessageUpdated {
                message_id: uuid_to_rest_id(ResourceKind::Message, id),
                room_id: room_id()?,
            })
        }
        // Verbs that change a room. The list follows the reference crate.
        "add" | "leave" | "create" | "update" | "assign" | "unassign" | "assignModerator"
        | "unassignModerator" | "lock" | "unlock" | "favorite" | "unfavorite" | "schedule" => {
            // TODO: For "create" the reference crate patches the activity id to get the room id.
            // We use the target id when it exists.
            Some(WebexEvent::RoomUpdated {
                room_id: room_id()?,
            })
        }
        _ => None,
    }
}

#[allow(deprecated)] // The ring provider is deprecated for missing post-quantum support. We want ring only.
fn tls_config() -> std::sync::Arc<rustls::ClientConfig> {
    let mut roots = rustls::RootCertStore::empty();
    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let provider = std::sync::Arc::new(rustls::crypto::ring::default_provider());
    let config = rustls::ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .expect("ring supports the default protocol versions")
        .with_root_certificates(roots)
        .with_no_client_auth();
    std::sync::Arc::new(config)
}

type Socket =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

fn ws_err(e: impl std::fmt::Display) -> Error {
    Error::WebSocket(e.to_string())
}

/// Opens the socket, sends the authorization message and waits for the first buffer message.
async fn open_socket(url: &str, token: &str) -> Result<Socket> {
    let connector = Connector::Rustls(tls_config());
    let (mut ws, _) = connect_async_tls_with_config(url, None, false, Some(connector))
        .await
        .map_err(ws_err)?;
    let auth = json!({
        "id": uuid::Uuid::new_v4().to_string(),
        "type": "authorization",
        "data": { "token": format!("Bearer {token}") },
    });
    ws.send(WsMessage::Text(auth.to_string().into()))
        .await
        .map_err(ws_err)?;
    let wait = async {
        loop {
            let frame = ws
                .next()
                .await
                .ok_or_else(|| ws_err("closed during authorization"))?;
            if let Some(value) = parse_frame(&frame.map_err(ws_err)?) {
                if let Some(id) = value.get("id").and_then(Value::as_str) {
                    send_ack(&mut ws, id).await.ok();
                }
                let event_type = value.pointer("/data/eventType").and_then(Value::as_str);
                if matches!(
                    event_type,
                    Some("mercury.buffer_state" | "mercury.registration_status")
                ) {
                    return Ok::<(), Error>(());
                }
            }
        }
    };
    // Webex does not always send buffer_state or registration_status after the authorization.
    // Webex closes the socket on a bad token. A socket that stays open counts as connected.
    match tokio::time::timeout(AUTH_TIMEOUT, wait).await {
        Ok(res) => res?,
        Err(_) => tracing::info!("no mercury ready event, the socket is open, going on"),
    }
    Ok(ws)
}

fn parse_frame(frame: &WsMessage) -> Option<Value> {
    match frame {
        WsMessage::Text(t) => serde_json::from_str(t.as_str()).ok(),
        WsMessage::Binary(b) => serde_json::from_slice(b).ok(),
        _ => None,
    }
}

async fn send_ack(ws: &mut Socket, message_id: &str) -> Result<()> {
    let ack = json!({ "type": "ack", "messageId": message_id });
    ws.send(WsMessage::Text(ack.to_string().into()))
        .await
        .map_err(ws_err)
}

/// Reads from an open socket until it closes or fails. Returns the reason.
async fn pump(ws: &mut Socket, tx: &mpsc::Sender<WebexEvent>) -> String {
    let mut ping = tokio::time::interval(PING_INTERVAL);
    ping.tick().await;
    loop {
        tokio::select! {
            _ = ping.tick() => {
                let msg = json!({ "id": uuid::Uuid::new_v4().to_string(), "type": "ping" });
                if let Err(e) = ws.send(WsMessage::Text(msg.to_string().into())).await {
                    return format!("ping failed: {e}");
                }
            }
            frame = tokio::time::timeout(READ_TIMEOUT, ws.next()) => {
                let frame = match frame {
                    Err(_) => return "read timeout".to_string(),
                    Ok(None) => return "connection closed".to_string(),
                    Ok(Some(Err(e))) => return format!("socket error: {e}"),
                    Ok(Some(Ok(f))) => f,
                };
                if let WsMessage::Close(c) = &frame {
                    return format!("closed by server: {c:?}");
                }
                let Some(value) = parse_frame(&frame) else { continue };
                if let Some(id) = value.get("id").and_then(Value::as_str)
                    && let Err(e) = send_ack(ws, id).await
                {
                    return format!("ack failed: {e}");
                }
                if let Some(event) = map_message(&value)
                    && tx.send(event).await.is_err()
                {
                    return String::new();
                }
            }
        }
    }
}

/// A registered device. `url` identifies it for refresh and delete.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Device {
    pub url: String,
    pub web_socket_url: String,
}

const EXCESSIVE_MESSAGE: &str = "Webex refused to register this app because the account has too many registered devices. \
rustyex removed its old devices and tried again, but Webex still refuses. Remove old devices in Webex or try again later.";

fn is_excessive_registrations(err: &Error) -> bool {
    matches!(err, Error::Api { status: 403, message, .. }
        if message.to_lowercase().contains("excessive device registrations"))
}

/// Accepts only urls on the same host as the registration url or on a Webex device host.
/// The token goes to these urls, so a changed database must not redirect it.
fn is_trusted_device_url(url: &str, wdm_url: &str) -> bool {
    let (Ok(url), Ok(wdm)) = (reqwest::Url::parse(url), reqwest::Url::parse(wdm_url)) else {
        return false;
    };
    let Some(host) = url.host_str() else {
        return false;
    };
    if wdm.host_str() == Some(host) && wdm.port_or_known_default() == url.port_or_known_default() {
        return true;
    }
    url.scheme() == "https" && (host == "wbx2.com" || host.ends_with(".wbx2.com"))
}

async fn read_device(resp: reqwest::Response, fallback_url: Option<&str>) -> Result<Device> {
    let status = resp.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err(Error::Unauthorized);
    }
    let bytes = resp.bytes().await?;
    if !status.is_success() {
        return Err(crate::client::api_error_from(status, &bytes));
    }
    let value: Value = serde_json::from_slice(&bytes)?;
    let web_socket_url = value
        .get("webSocketUrl")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| ws_err("device registration has no webSocketUrl"))?;
    let url = value
        .get("url")
        .and_then(Value::as_str)
        .or(fallback_url)
        .map(str::to_string)
        .ok_or_else(|| ws_err("device registration has no url"))?;
    Ok(Device {
        url,
        web_socket_url,
    })
}

/// POST on the devices url. Creates a new device.
async fn post_device(http: &reqwest::Client, wdm_url: &str, token: &str) -> Result<Device> {
    let resp = http
        .post(wdm_url)
        .bearer_auth(token)
        .json(&device_body())
        .send()
        .await?;
    read_device(resp, None).await
}

/// PUT on the device url with the registration body. Returns `None` when the device is gone (404).
/// The JS SDK refreshes a device the same way (internal-plugin-device, `Device.refresh`).
async fn put_device(
    http: &reqwest::Client,
    device_url: &str,
    token: &str,
) -> Result<Option<Device>> {
    let resp = http
        .put(device_url)
        .bearer_auth(token)
        .json(&device_body())
        .send()
        .await?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    read_device(resp, Some(device_url)).await.map(Some)
}

/// Deletes a device. A device that is already gone counts as deleted.
pub(crate) async fn delete_device(
    http: &reqwest::Client,
    wdm_url: &str,
    token: &str,
    device_url: &str,
) -> Result<()> {
    if !is_trusted_device_url(device_url, wdm_url) {
        return Err(ws_err("refusing to delete a device on an unknown host"));
    }
    let resp = http.delete(device_url).bearer_auth(token).send().await?;
    let status = resp.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err(Error::Unauthorized);
    }
    if status.is_success() || status == reqwest::StatusCode::NOT_FOUND {
        return Ok(());
    }
    let bytes = resp.bytes().await?;
    Err(crate::client::api_error_from(status, &bytes))
}

/// Deletes the devices that rustyex registered, except `keep`. Failures on single devices are logged.
async fn delete_own_devices(
    http: &reqwest::Client,
    wdm_url: &str,
    token: &str,
    keep: Option<&str>,
) -> Result<()> {
    let resp = http.get(wdm_url).bearer_auth(token).send().await?;
    let status = resp.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err(Error::Unauthorized);
    }
    let bytes = resp.bytes().await?;
    if !status.is_success() {
        return Err(crate::client::api_error_from(status, &bytes));
    }
    let list: Value = serde_json::from_slice(&bytes)?;
    let devices = list
        .get("devices")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for device in devices {
        let field = |name: &str| device.get(name).and_then(Value::as_str);
        // Devices of the old name rustex count as own devices too.
        let (Some("rustyex" | "rustex"), Some("rustyex" | "rustex"), Some(url)) =
            (field("name"), field("model"), field("url"))
        else {
            continue;
        };
        if Some(url) == keep {
            continue;
        }
        if let Err(e) = delete_device(http, wdm_url, token, url).await {
            tracing::warn!("could not delete an old device: {e}");
        }
    }
    Ok(())
}

/// Returns a registered device. Refreshes the stored device with PUT. Registers a new one
/// only when there is none or the PUT returns 404. On "excessive device registrations"
/// it deletes the old rustyex devices and tries once more.
pub(crate) async fn register_device(
    http: &reqwest::Client,
    wdm_url: &str,
    token: &str,
    stored: Option<&str>,
) -> Result<Device> {
    let stored = stored.filter(|url| {
        let trusted = is_trusted_device_url(url, wdm_url);
        if !trusted {
            tracing::warn!("ignoring a stored device url on an unknown host");
        }
        trusted
    });
    if let Some(url) = stored
        && let Some(device) = put_device(http, url, token).await?
    {
        return Ok(device);
    }
    match post_device(http, wdm_url, token).await {
        Err(e) if is_excessive_registrations(&e) => {
            tracing::warn!("too many device registrations, deleting old rustyex devices");
            delete_own_devices(http, wdm_url, token, stored).await?;
            match post_device(http, wdm_url, token).await {
                Err(e) if is_excessive_registrations(&e) => Err(Error::Api {
                    status: 403,
                    message: EXCESSIVE_MESSAGE.to_string(),
                    tracking_id: None,
                }),
                other => other,
            }
        }
        other => other,
    }
}

/// Reads the shared token. A refresh may have replaced it since the last read.
fn current_token(token: &std::sync::RwLock<String>) -> String {
    token.read().unwrap_or_else(|e| e.into_inner()).clone()
}

/// Task body. Runs until the receiver is dropped or the token is rejected.
/// `device_url` always holds the url of the current device.
pub(crate) async fn run(
    http: reqwest::Client,
    wdm_url: String,
    token: std::sync::Arc<std::sync::RwLock<String>>,
    first: Device,
    device_url: std::sync::Arc<std::sync::Mutex<String>>,
    tx: mpsc::Sender<WebexEvent>,
) {
    let mut ws_url = Some(first.web_socket_url);
    let mut backoff = BACKOFF_START;
    loop {
        if tx.is_closed() {
            return;
        }
        let attempt = async {
            let u = match ws_url.take() {
                Some(u) => u,
                None => {
                    let current = device_url.lock().unwrap_or_else(|e| e.into_inner()).clone();
                    let device =
                        register_device(&http, &wdm_url, &current_token(&token), Some(&current))
                            .await?;
                    *device_url.lock().unwrap_or_else(|e| e.into_inner()) = device.url;
                    device.web_socket_url
                }
            };
            let res = open_socket(&u, &current_token(&token)).await;
            if res.is_ok() {
                ws_url = Some(u);
            }
            res
        };
        let reason = match attempt.await {
            Ok(mut ws) => {
                backoff = BACKOFF_START;
                if tx.send(WebexEvent::Connected).await.is_err() {
                    return;
                }
                let reason = pump(&mut ws, &tx).await;
                if reason.is_empty() {
                    return;
                }
                reason
            }
            Err(Error::Unauthorized) => {
                tx.send(WebexEvent::Disconnected {
                    reason: "unauthorized".into(),
                })
                .await
                .ok();
                return;
            }
            Err(e) => e.to_string(),
        };
        tracing::warn!("mercury disconnected: {reason}");
        if tx.send(WebexEvent::Disconnected { reason }).await.is_err() {
            return;
        }
        tokio::time::sleep(backoff).await;
        backoff = (backoff * 2).min(BACKOFF_MAX);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn activity(verb: &str) -> Value {
        json!({
            "id": "env-1",
            "data": {
                "eventType": "conversation.activity",
                "activity": {
                    "id": "0b3a8a50-0000-4000-8000-0123456789ab",
                    "verb": verb,
                    "object": { "objectType": "comment", "id": "11111111-0000-4000-8000-0123456789ab" },
                    "target": { "id": "22222222-0000-4000-8000-0123456789ab", "objectType": "conversation" }
                }
            }
        })
    }

    #[test]
    fn maps_post_and_delete() {
        match map_message(&activity("post")) {
            Some(WebexEvent::MessageCreated {
                message_id,
                room_id,
            }) => {
                assert_eq!(
                    message_id,
                    uuid_to_rest_id(
                        ResourceKind::Message,
                        "0b3a8a50-0000-4000-8000-0123456789ab"
                    )
                );
                assert_eq!(
                    room_id,
                    uuid_to_rest_id(ResourceKind::Room, "22222222-0000-4000-8000-0123456789ab")
                );
            }
            other => panic!("unexpected {other:?}"),
        }
        assert!(matches!(
            map_message(&activity("delete")),
            Some(WebexEvent::MessageDeleted { .. })
        ));
    }

    #[test]
    fn maps_edit_activity_from_fixture() {
        let frame: Value =
            serde_json::from_str(include_str!("../tests/fixtures/mercury_edit.json")).unwrap();
        match map_message(&frame) {
            Some(WebexEvent::MessageUpdated {
                message_id,
                room_id,
            }) => {
                assert_eq!(
                    message_id,
                    uuid_to_rest_id(
                        ResourceKind::Message,
                        "11111111-0000-4000-8000-0123456789ab"
                    )
                );
                assert_eq!(
                    room_id,
                    uuid_to_rest_id(ResourceKind::Room, "22222222-0000-4000-8000-0123456789ab")
                );
            }
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn maps_acknowledge_with_actor() {
        let mut ack = activity("acknowledge");
        ack["data"]["activity"]["actor"] =
            json!({"entryUUID": "aaaa0000-0000-4000-8000-0123456789ab"});
        match map_message(&ack) {
            Some(WebexEvent::ReadMarkerMoved {
                room_id,
                message_id,
                actor_uuid,
            }) => {
                assert_eq!(
                    room_id,
                    uuid_to_rest_id(ResourceKind::Room, "22222222-0000-4000-8000-0123456789ab")
                );
                assert_eq!(
                    message_id,
                    uuid_to_rest_id(
                        ResourceKind::Message,
                        "11111111-0000-4000-8000-0123456789ab"
                    )
                );
                assert_eq!(actor_uuid, "aaaa0000-0000-4000-8000-0123456789ab");
            }
            other => panic!("unexpected {other:?}"),
        }
    }

    #[test]
    fn room_update_stays_a_room_event() {
        let mut room_update = activity("update");
        room_update["data"]["activity"]["object"]["objectType"] = json!("conversation");
        assert!(matches!(
            map_message(&room_update),
            Some(WebexEvent::RoomUpdated { .. })
        ));
        // An update without an object type keeps the old mapping.
        room_update["data"]["activity"]["object"] = json!({"id": "x"});
        assert!(matches!(
            map_message(&room_update),
            Some(WebexEvent::RoomUpdated { .. })
        ));
    }

    #[test]
    fn maps_room_changes_and_ignores_the_rest() {
        assert!(matches!(
            map_message(&activity("add")),
            Some(WebexEvent::RoomUpdated { .. })
        ));
        // An acknowledge without an actor is ignored.
        assert!(map_message(&activity("acknowledge")).is_none());
        // A typing frame without a space or an actor is ignored.
        assert!(map_message(&json!({"data": {"eventType": "status.start_typing"}})).is_none());
        assert!(map_message(&json!({"data": {"eventType": "status.other"}})).is_none());
    }

    #[test]
    fn maps_typing_frames() {
        let frame = json!({"data": {
            "eventType": "status.start_typing",
            "conversationId": "22222222-0000-4000-8000-0123456789ab",
            "actor": {"id": "aaaa0000-0000-4000-8000-0123456789ab"}
        }});
        match map_message(&frame) {
            Some(WebexEvent::Typing { room_id, actor_uuid }) => {
                assert_eq!(
                    room_id,
                    uuid_to_rest_id(ResourceKind::Room, "22222222-0000-4000-8000-0123456789ab")
                );
                assert_eq!(actor_uuid, "aaaa0000-0000-4000-8000-0123456789ab");
            }
            other => panic!("unexpected {other:?}"),
        }
        let alt = json!({"data": {
            "eventType": "status.start_typing",
            "conversationId": "22222222-0000-4000-8000-0123456789ab",
            "actorId": "bbbb0000-0000-4000-8000-0123456789ab"
        }});
        assert!(matches!(map_message(&alt), Some(WebexEvent::Typing { .. })));
    }
}
