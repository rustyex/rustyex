use webex_api::{Error, WebexClient};
use wiremock::matchers::{header, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn json(body: &str) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
}

async fn setup() -> (MockServer, WebexClient) {
    let server = MockServer::start().await;
    let client = WebexClient::with_base_url("tok", server.uri());
    (server, client)
}

#[tokio::test]
async fn list_reads_fields_and_sends_the_token() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingTranscripts"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(json(include_str!("fixtures/meeting_transcripts.json")))
        .mount(&server)
        .await;
    let from = "2026-12-10T00:00:00Z".parse().unwrap();
    let to = "2026-12-17T00:00:00Z".parse().unwrap();
    let list = client.list_meeting_transcripts(from, to).await.unwrap();
    assert_eq!(list.len(), 2);
    assert_eq!(list[0].id, "tr-new");
    assert_eq!(list[0].meeting_id.as_deref(), Some("ser1_I_200"));
    assert_eq!(list[0].meeting_series_id.as_deref(), Some("ser1"));
    assert_eq!(list[0].duration, Some(1800));
    assert_eq!(list[1].status.as_deref(), Some("deleted"));
}

#[tokio::test]
async fn list_splits_a_long_range_into_30_day_windows() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingTranscripts"))
        .respond_with(json(r#"{"items":[]}"#))
        .mount(&server)
        .await;
    let from = "2026-09-17T00:00:00Z".parse().unwrap();
    let to = "2026-12-17T00:00:00Z".parse().unwrap();
    client.list_meeting_transcripts(from, to).await.unwrap();
    let reqs = server.received_requests().await.unwrap();
    assert_eq!(reqs.len(), 4);
    assert!(reqs.iter().all(|r| r.url.query().unwrap().contains("max=100")));
}

#[tokio::test]
async fn list_reports_a_missing_scope_as_403() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingTranscripts"))
        .respond_with(
            ResponseTemplate::new(403)
                .set_body_raw(r#"{"message":"missing scope"}"#, "application/json"),
        )
        .mount(&server)
        .await;
    let from = "2026-12-10T00:00:00Z".parse().unwrap();
    let to = "2026-12-17T00:00:00Z".parse().unwrap();
    let err = client.list_meeting_transcripts(from, to).await.unwrap_err();
    assert!(matches!(err, Error::Api { status: 403, .. }));
}

#[tokio::test]
async fn download_asks_for_the_format() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingTranscripts/tr-new/download"))
        .and(query_param("format", "txt"))
        .respond_with(ResponseTemplate::new(200).set_body_string("Ana 00:00:01\nHello"))
        .expect(1)
        .mount(&server)
        .await;
    let text = client.download_meeting_transcript("tr-new", "txt").await.unwrap();
    assert!(text.contains("Hello"));
}

#[tokio::test]
async fn summary_reads_text_and_action_items() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingSummaries"))
        .and(query_param("meetingId", "ser1_I_200"))
        .respond_with(json(include_str!("fixtures/meeting_summary.json")))
        .mount(&server)
        .await;
    let s = client.get_meeting_summary("ser1_I_200").await.unwrap().unwrap();
    assert_eq!(s.text(), "The team agreed to ship on Friday.");
    assert_eq!(
        s.action_item_texts(),
        ["Ana sends the release notes.", "Ben books the review room."]
    );
}

#[tokio::test]
async fn summary_404_is_none() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingSummaries"))
        .respond_with(ResponseTemplate::new(404).set_body_raw(r#"{"message":"not found"}"#, "application/json"))
        .mount(&server)
        .await;
    assert!(client.get_meeting_summary("x").await.unwrap().is_none());
}

#[tokio::test]
async fn summary_accepts_an_items_list() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/meetingSummaries"))
        .respond_with(json(r#"{"items":[{"meetingId":"m","summary":"Short."}]}"#))
        .mount(&server)
        .await;
    let s = client.get_meeting_summary("m").await.unwrap().unwrap();
    assert_eq!(s.text(), "Short.");
}
