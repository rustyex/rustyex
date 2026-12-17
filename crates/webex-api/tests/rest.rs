use std::time::Instant;

use webex_api::{Attachment, Error, MessageQuery, NewMessage, WebexClient};
use wiremock::matchers::{body_json, header, method, path, query_param};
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
async fn me_sends_bearer_token() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(json(include_str!("fixtures/person.json")))
        .expect(1)
        .mount(&server)
        .await;
    let me = client.me().await.unwrap();
    assert_eq!(me.display_name, "John Andersen");
    assert_eq!(me.emails, vec!["john.andersen@example.com"]);
}

#[tokio::test]
async fn get_person_and_room() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/people/abc"))
        .respond_with(json(include_str!("fixtures/person.json")))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/rooms/room1"))
        .respond_with(json(include_str!("fixtures/room.json")))
        .mount(&server)
        .await;
    assert_eq!(
        client.get_person("abc").await.unwrap().nick_name.as_deref(),
        Some("John")
    );
    let room = client.get_room("room1").await.unwrap();
    assert_eq!(room.title, "Project Unicorn");
    assert_eq!(room.description.as_deref(), Some("Plans and launch dates"));
}

#[tokio::test]
async fn list_rooms_follows_next_link() {
    let (server, client) = setup().await;
    let next = format!(
        "<{}/rooms?sortBy=lastactivity&max=1000&cursor=2>; rel=\"next\"",
        server.uri()
    );
    Mock::given(method("GET"))
        .and(path("/rooms"))
        .and(query_param("sortBy", "lastactivity"))
        .and(query_param("max", "1000"))
        .and(query_param("cursor", "2"))
        .respond_with(json(include_str!("fixtures/rooms_page2.json")))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/rooms"))
        .and(query_param("sortBy", "lastactivity"))
        .and(query_param("max", "1000"))
        .respond_with(
            json(include_str!("fixtures/rooms_page1.json")).insert_header("Link", next.as_str()),
        )
        .up_to_n_times(1)
        .expect(1)
        .mount(&server)
        .await;
    let rooms = client.list_rooms().await.unwrap();
    let ids: Vec<_> = rooms.iter().map(|r| r.id.as_str()).collect();
    assert_eq!(ids, vec!["room1", "room2"]);
}

#[tokio::test]
async fn refuses_next_link_to_other_host() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/rooms"))
        .respond_with(
            json(include_str!("fixtures/rooms_page1.json"))
                .insert_header("Link", "<https://evil.example.com/rooms?x=1>; rel=\"next\""),
        )
        .mount(&server)
        .await;
    assert!(matches!(client.list_rooms().await, Err(Error::Api { .. })));
}

#[tokio::test]
async fn teams_and_memberships() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/teams"))
        .respond_with(json(include_str!("fixtures/teams.json")))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/memberships"))
        .and(query_param("roomId", "room1"))
        .respond_with(json(include_str!("fixtures/memberships.json")))
        .mount(&server)
        .await;
    assert_eq!(client.list_teams().await.unwrap()[0].name, "Rust team");
    assert!(client.list_memberships("room1").await.unwrap()[0].is_moderator);
}

#[tokio::test]
async fn list_messages_sends_query() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/messages"))
        .and(query_param("roomId", "room1"))
        .and(query_param("max", "50"))
        .and(query_param("beforeMessage", "msg9"))
        .respond_with(json(include_str!("fixtures/messages.json")))
        .expect(1)
        .mount(&server)
        .await;
    let q = MessageQuery {
        room_id: "room1".into(),
        before_message: Some("msg9".into()),
        max: Some(50),
        ..Default::default()
    };
    let msgs = client.list_messages(&q).await.unwrap();
    assert_eq!(msgs.len(), 2);
    assert_eq!(msgs[0].markdown.as_deref(), Some("**Hello**"));
}

#[tokio::test]
async fn message_crud() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/messages/msg1"))
        .respond_with(json(include_str!("fixtures/message.json")))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/messages"))
        .and(body_json(
            serde_json::json!({"roomId": "room1", "markdown": "**Hello**"}),
        ))
        .respond_with(json(include_str!("fixtures/message.json")))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("PUT"))
        .and(path("/messages/msg1"))
        .and(body_json(
            serde_json::json!({"roomId": "room1", "markdown": "new"}),
        ))
        .respond_with(json(include_str!("fixtures/message.json")))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path("/messages/msg1"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;

    assert_eq!(client.get_message("msg1").await.unwrap().id, "msg1");
    let new = NewMessage {
        room_id: Some("room1".into()),
        markdown: Some("**Hello**".into()),
        ..Default::default()
    };
    assert_eq!(client.send_message(&new).await.unwrap().id, "msg1");
    client.edit_message("msg1", "room1", "new").await.unwrap();
    client.delete_message("msg1").await.unwrap();
}

#[tokio::test]
async fn message_id_with_slash_is_encoded() {
    let (server, client) = setup().await;
    Mock::given(method("DELETE"))
        .and(path("/messages/a%2Fb"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    client.delete_message("a/b").await.unwrap();
}

#[tokio::test]
async fn send_message_with_file_is_multipart() {
    let (server, client) = setup().await;
    Mock::given(method("POST"))
        .and(path("/messages"))
        .respond_with(json(include_str!("fixtures/message.json")))
        .expect(1)
        .mount(&server)
        .await;
    let new = NewMessage {
        room_id: Some("room1".into()),
        text: Some("see file".into()),
        ..Default::default()
    };
    let file = Attachment {
        file_name: "note.txt".into(),
        mime_type: "text/plain".into(),
        bytes: b"hello file".to_vec(),
    };
    client.send_message_with_file(&new, file).await.unwrap();

    let req = &server.received_requests().await.unwrap()[0];
    let ct = req
        .headers
        .get("content-type")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    assert!(ct.starts_with("multipart/form-data; boundary="), "{ct}");
    let body = String::from_utf8_lossy(&req.body).to_string();
    assert!(body.contains("name=\"roomId\""));
    assert!(body.contains("name=\"text\""));
    assert!(body.contains("name=\"files\"; filename=\"note.txt\""));
    assert!(body.contains("Content-Type: text/plain"));
    assert!(body.contains("hello file"));
}

#[tokio::test]
async fn download_file_reads_name_and_bytes() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/contents/abc"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("Content-Disposition", "attachment; filename=\"report.pdf\"")
                .set_body_bytes(vec![1u8, 2, 3]),
        )
        .mount(&server)
        .await;
    let (name, bytes) = client
        .download_file(&format!("{}/contents/abc", server.uri()))
        .await
        .unwrap();
    assert_eq!(name, "report.pdf");
    assert_eq!(bytes, vec![1, 2, 3]);
    assert!(
        client
            .download_file("https://evil.example.com/x")
            .await
            .is_err()
    );
}

#[tokio::test]
async fn maps_401_to_unauthorized() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(
            ResponseTemplate::new(401)
                .set_body_raw("{\"message\":\"bad token\"}", "application/json"),
        )
        .mount(&server)
        .await;
    assert!(matches!(client.me().await, Err(Error::Unauthorized)));
}

#[tokio::test]
async fn maps_other_errors_with_tracking_id() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/rooms/x"))
        .respond_with(
            ResponseTemplate::new(400)
                .set_body_raw(include_str!("fixtures/error_400.json"), "application/json"),
        )
        .mount(&server)
        .await;
    match client.get_room("x").await {
        Err(Error::Api {
            status,
            message,
            tracking_id,
        }) => {
            assert_eq!(status, 400);
            assert!(message.starts_with("The request could not be understood"));
            assert_eq!(tracking_id.as_deref(), Some("ROUTER_5A1B2C3D"));
        }
        other => panic!("unexpected {other:?}"),
    }
}

#[tokio::test]
async fn retries_once_after_429() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(ResponseTemplate::new(429).insert_header("Retry-After", "1"))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(json(include_str!("fixtures/person.json")))
        .mount(&server)
        .await;
    let start = Instant::now();
    client.me().await.unwrap();
    assert!(start.elapsed().as_millis() >= 900);
}

#[tokio::test]
async fn second_429_is_rate_limited() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(ResponseTemplate::new(429).insert_header("Retry-After", "0"))
        .expect(2)
        .mount(&server)
        .await;
    assert!(matches!(
        client.me().await,
        Err(Error::RateLimited {
            retry_after_secs: 0
        })
    ));
}

#[tokio::test]
async fn create_and_update_room() {
    let (server, client) = setup().await;
    Mock::given(method("POST"))
        .and(path("/rooms"))
        .and(body_json(serde_json::json!({ "title": "New space" })))
        .respond_with(json(include_str!("fixtures/room.json")))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("PUT"))
        .and(path("/rooms/room1"))
        .and(body_json(serde_json::json!({ "title": "Renamed" })))
        .respond_with(json(include_str!("fixtures/room.json")))
        .expect(1)
        .mount(&server)
        .await;
    assert_eq!(client.create_room("New space").await.unwrap().id, "room1");
    assert_eq!(
        client
            .update_room("room1", "Renamed", None)
            .await
            .unwrap()
            .id,
        "room1"
    );
}

#[tokio::test]
async fn update_room_sends_description() {
    let (server, client) = setup().await;
    Mock::given(method("PUT"))
        .and(path("/rooms/room1"))
        .and(body_json(
            serde_json::json!({ "title": "Renamed", "description": "About it" }),
        ))
        .respond_with(json(include_str!("fixtures/room.json")))
        .expect(1)
        .mount(&server)
        .await;
    assert_eq!(
        client
            .update_room("room1", "Renamed", Some("About it"))
            .await
            .unwrap()
            .id,
        "room1"
    );
}

#[tokio::test]
async fn delete_room_sends_delete() {
    let (server, client) = setup().await;
    Mock::given(method("DELETE"))
        .and(path("/rooms/room1"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    client.delete_room("room1").await.unwrap();
}

#[tokio::test]
async fn get_people_batches_ids() {
    let (server, client) = setup().await;
    let person = |id: &str| {
        format!(
            r#"{{"id":"{id}","displayName":"P {id}","emails":["{id}@example.com"],"status":"active",
        "phoneNumbers":[{{"type":"work","value":"+1 555 0100"}}],"lastActivity":"2024-05-01T10:00:00.000Z"}}"#
        )
    };
    Mock::given(method("GET"))
        .and(path("/people"))
        .and(query_param("id", "a,b"))
        .respond_with(json(&format!(
            r#"{{"items":[{},{}]}}"#,
            person("a"),
            person("b")
        )))
        .expect(1)
        .mount(&server)
        .await;
    let ids: Vec<String> = (0..86).map(|i| format!("x{i}")).collect();
    let first_85 = ids[..85].join(",");
    Mock::given(method("GET"))
        .and(path("/people"))
        .and(query_param("id", first_85.as_str()))
        .respond_with(json(r#"{"items":[]}"#))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people"))
        .and(query_param("id", "x85"))
        .respond_with(json(&format!(r#"{{"items":[{}]}}"#, person("x85"))))
        .expect(1)
        .mount(&server)
        .await;
    let people = client.get_people(&["a".into(), "b".into()]).await.unwrap();
    assert_eq!(people.len(), 2);
    assert_eq!(people[0].status.as_deref(), Some("active"));
    assert_eq!(people[0].phone_numbers[0].value, "+1 555 0100");
    assert_eq!(people[0].phone_numbers[0].kind.as_deref(), Some("work"));
    assert!(people[0].title.is_none());
    let more = client.get_people(&ids).await.unwrap();
    assert_eq!(more.len(), 1);
}

#[tokio::test]
async fn personal_meeting_room_and_errors() {
    let (server, client) = setup().await;
    Mock::given(method("GET")).and(path("/meetingPreferences/personalMeetingRoom"))
        .respond_with(json(r#"{"topic":"My room","hostPin":"1234","personalMeetingRoomLink":"https://x.webex.com/meet/me",
            "sipAddress":"me@x.webex.com","telephony":{"accessCode":"2551 234 567","callInNumbers":[]}}"#))
        .up_to_n_times(1).expect(1).mount(&server).await;
    let room = client.personal_meeting_room().await.unwrap();
    assert_eq!(room.host_pin.as_deref(), Some("1234"));
    assert_eq!(
        room.personal_meeting_room_link.as_deref(),
        Some("https://x.webex.com/meet/me")
    );
    assert_eq!(
        room.telephony.unwrap().access_code.as_deref(),
        Some("2551 234 567")
    );
    Mock::given(method("GET"))
        .and(path("/meetingPreferences/personalMeetingRoom"))
        .respond_with(
            ResponseTemplate::new(403)
                .set_body_raw(r#"{"message":"Forbidden"}"#, "application/json"),
        )
        .expect(1)
        .mount(&server)
        .await;
    assert!(matches!(
        client.personal_meeting_room().await,
        Err(Error::Api { status: 403, .. })
    ));
}

#[tokio::test]
async fn find_membership_filters_by_person() {
    let (server, client) = setup().await;
    let membership = r#"{"items":[{"id":"m1","roomId":"room1","personId":"p1","isModerator":true,"created":"2024-01-01T00:00:00.000Z"}]}"#;
    Mock::given(method("GET"))
        .and(path("/memberships"))
        .and(query_param("roomId", "room1"))
        .and(query_param("personId", "p1"))
        .respond_with(json(membership))
        .expect(1)
        .mount(&server)
        .await;
    let found = client.find_membership("room1", "p1").await.unwrap();
    assert!(found[0].is_moderator);
}

#[tokio::test]
async fn add_and_delete_membership() {
    let (server, client) = setup().await;
    let membership = r#"{"id":"m1","roomId":"room1","personId":"p1","personEmail":"a@example.com",
        "personDisplayName":"Ann","isModerator":false,"created":"2024-01-01T00:00:00.000Z"}"#;
    Mock::given(method("POST"))
        .and(path("/memberships"))
        .and(body_json(
            serde_json::json!({ "roomId": "room1", "personEmail": "a@example.com" }),
        ))
        .respond_with(json(membership))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path("/memberships/m1"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&server)
        .await;
    let m = client
        .add_membership("room1", "a@example.com")
        .await
        .unwrap();
    assert_eq!(m.person_display_name.as_deref(), Some("Ann"));
    client.delete_membership("m1").await.unwrap();
}

#[tokio::test]
async fn search_people_by_name_and_email() {
    let (server, client) = setup().await;
    let list = format!(r#"{{"items":[{}]}}"#, include_str!("fixtures/person.json"));
    Mock::given(method("GET"))
        .and(path("/people"))
        .and(query_param("displayName", "John"))
        .respond_with(json(&list))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people"))
        .and(query_param("email", "john@example.com"))
        .respond_with(json(r#"{"items":[]}"#))
        .expect(1)
        .mount(&server)
        .await;
    assert_eq!(client.search_people("John", 10).await.unwrap().len(), 1);
    assert!(
        client
            .search_people("john@example.com", 10)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn list_meetings_sends_range() {
    let (server, client) = setup().await;
    let body = r#"{"items":[{"id":"mt1","title":"Standup","start":"2024-01-02T09:00:00Z",
        "end":"2024-01-02T09:15:00Z","webLink":"https://example.webex.com/m/1","hostDisplayName":"Ann",
        "meetingNumber":"123456789"}]}"#;
    Mock::given(method("GET"))
        .and(path("/meetings"))
        .and(query_param("meetingType", "scheduledMeeting"))
        .and(query_param("from", "2024-01-02T08:00:00.000Z"))
        .and(query_param("to", "2024-01-09T08:00:00.000Z"))
        .respond_with(json(body))
        .expect(1)
        .mount(&server)
        .await;
    let from = "2024-01-02T08:00:00Z".parse().unwrap();
    let to = "2024-01-09T08:00:00Z".parse().unwrap();
    let meetings = client.list_meetings(from, to).await.unwrap();
    assert_eq!(meetings[0].title, "Standup");
    assert_eq!(meetings[0].meeting_number.as_deref(), Some("123456789"));
    assert!(meetings[0].room_id.is_none());
}

#[tokio::test]
async fn room_meeting_info_parses() {
    let (server, client) = setup().await;
    Mock::given(method("GET"))
        .and(path("/rooms/room1/meetingInfo"))
        .respond_with(json(
            r#"{"roomId":"room1","meetingLink":"https://example.webex.com/meet/ann",
            "sipAddress":"ann@example.webex.com","meetingNumber":"1234"}"#,
        ))
        .expect(1)
        .mount(&server)
        .await;
    let info = client.room_meeting_info("room1").await.unwrap();
    assert_eq!(
        info.meeting_link.as_deref(),
        Some("https://example.webex.com/meet/ann")
    );
    assert_eq!(info.sip_address.as_deref(), Some("ann@example.webex.com"));
}

#[tokio::test]
async fn file_info_reads_head_headers() {
    let (server, client) = setup().await;
    Mock::given(method("HEAD"))
        .and(path("/contents/abc"))
        .and(header("authorization", "Bearer tok"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("Content-Disposition", "attachment; filename=\"report.png\"")
                .insert_header("Content-Type", "image/PNG; charset=binary")
                .insert_header("Content-Length", "2048"),
        )
        .expect(1)
        .mount(&server)
        .await;
    let meta = client
        .file_info(&format!("{}/contents/abc", server.uri()))
        .await
        .unwrap();
    assert_eq!(meta.name, "report.png");
    assert_eq!(meta.mime_type.as_deref(), Some("image/png"));
    assert_eq!(meta.size, Some(2048));
}

#[tokio::test]
async fn file_info_refuses_other_hosts() {
    let (_server, client) = setup().await;
    let err = client
        .file_info("https://evil.example.com/file")
        .await
        .unwrap_err();
    assert!(err.to_string().contains("refusing to send the token"));
}
