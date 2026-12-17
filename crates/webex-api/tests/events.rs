//! Mercury test with a local websocket server and a mock device registration.

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;
use webex_api::{WebexClient, WebexEvent};
use wiremock::matchers::{header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

const MSG_UUID: &str = "0b3a8a50-0000-4000-8000-0123456789ab";
const ROOM_UUID: &str = "22222222-0000-4000-8000-0123456789ab";

fn text(v: Value) -> Message {
    Message::Text(v.to_string().into())
}

fn post() -> Value {
    json!({"id": "env-post", "data": {"eventType": "conversation.activity", "activity": {
        "id": MSG_UUID, "verb": "post",
        "target": {"id": ROOM_UUID, "objectType": "conversation"}}}})
}

#[tokio::test]
async fn connects_acks_maps_and_reconnects() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let ws_url = format!("ws://{}/mercury", listener.local_addr().unwrap());

    let (acks_tx, mut acks_rx) = tokio::sync::mpsc::unbounded_channel::<Value>();
    tokio::spawn(async move {
        for round in 0..2 {
            let (stream, _) = listener.accept().await.unwrap();
            let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
            // The first message is the authorization.
            let auth: Value =
                serde_json::from_str(ws.next().await.unwrap().unwrap().to_text().unwrap()).unwrap();
            assert_eq!(auth["type"], "authorization");
            assert_eq!(auth["data"]["token"], "Bearer tok");
            ws.send(text(
                json!({"id": "env-buf", "data": {"eventType": "mercury.buffer_state"}}),
            ))
            .await
            .unwrap();
            if round == 0 {
                ws.send(text(post())).await.unwrap();
                // Collect acks for the buffer message and the post.
                for _ in 0..2 {
                    let m = ws.next().await.unwrap().unwrap();
                    acks_tx
                        .send(serde_json::from_str(m.to_text().unwrap()).unwrap())
                        .unwrap();
                }
                ws.close(None).await.ok();
            } else {
                let del = json!({"id": "env-del", "data": {"eventType": "conversation.activity", "activity": {
                    "id": "99999999-0000-4000-8000-0123456789ab", "verb": "delete",
                    "object": {"id": MSG_UUID}, "target": {"id": ROOM_UUID}}}});
                ws.send(text(del)).await.unwrap();
                while ws.next().await.is_some() {}
            }
        }
    });

    let api = MockServer::start().await;
    let reg = include_str!("fixtures/device.json").replace("WS_URL_PLACEHOLDER", &ws_url);
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(ResponseTemplate::new(200).set_body_raw(reg, "application/json"))
        .mount(&api)
        .await;

    let client = WebexClient::with_base_url("tok", api.uri())
        .with_wdm_url(format!("{}/wdm/devices", api.uri()));
    let mut stream = client.connect_events().await.unwrap();

    let next = async |s: &mut webex_api::EventStream| {
        tokio::time::timeout(std::time::Duration::from_secs(10), s.next())
            .await
            .unwrap()
            .unwrap()
    };
    assert_eq!(next(&mut stream).await, WebexEvent::Connected);
    match next(&mut stream).await {
        WebexEvent::MessageCreated {
            message_id,
            room_id,
        } => {
            assert_eq!(
                message_id,
                webex_api::uuid_to_rest_id(webex_api::ResourceKind::Message, MSG_UUID)
            );
            assert_eq!(
                room_id,
                webex_api::uuid_to_rest_id(webex_api::ResourceKind::Room, ROOM_UUID)
            );
        }
        other => panic!("unexpected {other:?}"),
    }
    let a1 = acks_rx.recv().await.unwrap();
    let a2 = acks_rx.recv().await.unwrap();
    assert_eq!(a1, json!({"type": "ack", "messageId": "env-buf"}));
    assert_eq!(a2, json!({"type": "ack", "messageId": "env-post"}));

    assert!(matches!(
        next(&mut stream).await,
        WebexEvent::Disconnected { .. }
    ));
    assert_eq!(next(&mut stream).await, WebexEvent::Connected);
    assert!(matches!(
        next(&mut stream).await,
        WebexEvent::MessageDeleted { .. }
    ));
}

#[tokio::test]
async fn registration_401_is_unauthorized() {
    let api = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(401))
        .mount(&api)
        .await;
    let client = WebexClient::with_base_url("bad", api.uri())
        .with_wdm_url(format!("{}/wdm/devices", api.uri()));
    assert!(matches!(
        client.connect_events().await,
        Err(webex_api::Error::Unauthorized)
    ));
}
