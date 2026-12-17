//! Device registration against a mock Webex device service.

use serde_json::json;
use webex_api::{Error, WebexClient};
use wiremock::matchers::{header, method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn device(server: &MockServer, id: &str) -> serde_json::Value {
    json!({
        "url": format!("{}/wdm/devices/{id}", server.uri()),
        "webSocketUrl": format!("ws://127.0.0.1:1/{id}"),
        "name": "rustyex",
        "model": "rustyex",
    })
}

fn client(server: &MockServer) -> WebexClient {
    WebexClient::with_base_url("tok", server.uri())
        .with_wdm_url(format!("{}/wdm/devices", server.uri()))
}

fn excessive() -> ResponseTemplate {
    ResponseTemplate::new(403)
        .set_body_json(json!({"message": "User has excessive device registrations"}))
}

#[tokio::test]
async fn registers_a_new_device_without_a_stored_url() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "new")))
        .expect(1)
        .mount(&server)
        .await;
    let d = client(&server).register_device(None).await.unwrap();
    assert_eq!(d.url, format!("{}/wdm/devices/new", server.uri()));
}

#[tokio::test]
async fn refreshes_the_stored_device_with_put_and_does_not_register() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/wdm/devices/old"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "old")))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(500))
        .expect(0)
        .mount(&server)
        .await;
    let stored = format!("{}/wdm/devices/old", server.uri());
    let d = client(&server)
        .register_device(Some(&stored))
        .await
        .unwrap();
    assert_eq!(d.url, stored);
}

#[tokio::test]
async fn registers_again_when_the_put_returns_404() {
    let server = MockServer::start().await;
    Mock::given(method("PUT"))
        .and(path("/wdm/devices/gone"))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "fresh")))
        .expect(1)
        .mount(&server)
        .await;
    let stored = format!("{}/wdm/devices/gone", server.uri());
    let d = client(&server)
        .register_device(Some(&stored))
        .await
        .unwrap();
    assert_eq!(d.url, format!("{}/wdm/devices/fresh", server.uri()));
}

#[tokio::test]
async fn ignores_a_stored_url_on_an_unknown_host() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "fresh")))
        .expect(1)
        .mount(&server)
        .await;
    let d = client(&server)
        .register_device(Some("https://evil.example.com/wdm/devices/x"))
        .await
        .unwrap();
    assert!(d.url.ends_with("/fresh"));
}

#[tokio::test]
async fn deletes_old_rustyex_devices_on_403_and_retries_once() {
    let server = MockServer::start().await;
    // The first POST fails, the second one works.
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(excessive())
        .up_to_n_times(1)
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "fresh")))
        .expect(1)
        .mount(&server)
        .await;
    let u = |id: &str| format!("{}/wdm/devices/{id}", server.uri());
    Mock::given(method("GET"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"devices": [
            {"name": "rustyex", "model": "rustyex", "url": u("a")},
            {"name": "rustyex", "model": "rustyex", "url": u("b")},
            {"name": "browser", "model": "web-js-sdk", "url": u("sdk")},
            {"name": "rustyex", "model": "other", "url": u("other")},
            {"name": "rustex", "model": "rustex", "url": u("legacy")},
        ]})))
        .expect(1)
        .mount(&server)
        .await;
    for id in ["a", "b", "legacy"] {
        Mock::given(method("DELETE"))
            .and(path(format!("/wdm/devices/{id}")))
            .respond_with(ResponseTemplate::new(204))
            .expect(1)
            .mount(&server)
            .await;
    }
    // Any other delete would hit this mock and fail the test.
    Mock::given(method("DELETE"))
        .respond_with(ResponseTemplate::new(204))
        .expect(0)
        .mount(&server)
        .await;
    let d = client(&server).register_device(None).await.unwrap();
    assert!(d.url.ends_with("/fresh"));
}

#[tokio::test]
async fn keeps_the_stored_device_when_it_cleans_up() {
    let server = MockServer::start().await;
    let stored = format!("{}/wdm/devices/keep", server.uri());
    Mock::given(method("PUT"))
        .respond_with(ResponseTemplate::new(404))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(excessive())
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(device(&server, "fresh")))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"devices": [
            {"name": "rustyex", "model": "rustyex", "url": stored.clone()},
        ]})))
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .respond_with(ResponseTemplate::new(204))
        .expect(0)
        .mount(&server)
        .await;
    client(&server)
        .register_device(Some(&stored))
        .await
        .unwrap();
}

#[tokio::test]
async fn reports_a_readable_error_when_the_retry_fails() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(excessive())
        .expect(2)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/wdm/devices"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"devices": []})))
        .expect(1)
        .mount(&server)
        .await;
    let err = client(&server).register_device(None).await.unwrap_err();
    match err {
        Error::Api {
            status: 403,
            message,
            ..
        } => assert!(message.contains("too many registered devices")),
        other => panic!("unexpected {other:?}"),
    }
}

#[tokio::test]
async fn other_403_errors_are_not_retried() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(403).set_body_json(json!({"message": "Forbidden"})))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;
    assert!(matches!(
        client(&server).register_device(None).await,
        Err(Error::Api { status: 403, .. })
    ));
}

#[tokio::test]
async fn delete_device_accepts_404() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/wdm/devices/x"))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;
    client(&server)
        .delete_device(&format!("{}/wdm/devices/x", server.uri()))
        .await
        .unwrap();
    assert!(
        client(&server)
            .delete_device("https://evil.example.com/wdm/devices/x")
            .await
            .is_err()
    );
}
