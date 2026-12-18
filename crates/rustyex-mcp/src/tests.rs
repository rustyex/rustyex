//! Tests of the tools, the approval gate, the token check over HTTP and the bridge.

use crate::bridge::{self, BridgeConfig};
use crate::{
    ActivityLog, ApprovalRequest, CalendarAnswer, CalendarItem, Core, Decision, Host, MemoryTokenStore,
    Outcome, TokenManager, ToolErrorKind, ToolMode, serve,
};
use async_trait::async_trait;
use chrono::{DateTime, TimeZone, Utc};
use rustyex_core::{Engine, Store};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use webex_api::{Person, Room, WebexClient};
use wiremock::matchers::{body_partial_json, method, path, query_param};
use wiremock::{Mock, MockServer, ResponseTemplate};

/// A host for the tests. It has a real engine on a store in memory and a mock Webex server.
struct TestHost {
    engine: Mutex<Option<Arc<Engine>>>,
    modes: Mutex<BTreeMap<String, ToolMode>>,
    answer: Mutex<Decision>,
    asked: Mutex<Vec<ApprovalRequest>>,
    calendar: Mutex<Option<Vec<CalendarItem>>>,
    /// When set, `approve` waits until `release` fires. It models a user who has not answered yet.
    hold: Mutex<bool>,
    release: tokio::sync::Notify,
}

impl TestHost {
    fn new(engine: Arc<Engine>) -> Arc<Self> {
        Arc::new(Self {
            engine: Mutex::new(Some(engine)),
            modes: Mutex::new(BTreeMap::new()),
            answer: Mutex::new(Decision::Approved),
            asked: Mutex::new(Vec::new()),
            calendar: Mutex::new(None),
            hold: Mutex::new(false),
            release: tokio::sync::Notify::new(),
        })
    }

    fn set_mode(&self, tool: &str, mode: ToolMode) {
        self.modes.lock().unwrap().insert(tool.to_string(), mode);
    }

    fn asked(&self) -> Vec<ApprovalRequest> {
        self.asked.lock().unwrap().clone()
    }
}

#[async_trait]
impl Host for TestHost {
    async fn engine(&self) -> Option<Arc<Engine>> {
        self.engine.lock().unwrap().clone()
    }

    fn mode(&self, tool: &str) -> ToolMode {
        let default = crate::policy::spec(tool).map(|s| s.default_mode()).unwrap_or(ToolMode::Off);
        self.modes.lock().unwrap().get(tool).copied().unwrap_or(default)
    }

    async fn approve(&self, request: ApprovalRequest) -> Decision {
        self.asked.lock().unwrap().push(request);
        let hold = *self.hold.lock().unwrap();
        if hold {
            self.release.notified().await;
        }
        *self.answer.lock().unwrap()
    }

    async fn calendar(&self, _from: DateTime<Utc>, _to: DateTime<Utc>) -> CalendarAnswer {
        match self.calendar.lock().unwrap().clone() {
            Some(list) => CalendarAnswer::Events(list),
            None => CalendarAnswer::NotAllowed,
        }
    }

    fn utc_offset_minutes(&self) -> i32 {
        0
    }
}

fn person(id: &str, name: &str) -> Person {
    serde_json::from_value(json!({"id": id, "displayName": name, "emails": [format!("{id}@example.com")]})).unwrap()
}

fn room(id: &str, title: &str) -> Room {
    serde_json::from_value(json!({"id": id, "title": title, "type": "group", "isLocked": false,
        "lastActivity": "2026-12-10T10:00:00.000Z", "created": "2026-01-01T00:00:00.000Z"}))
    .unwrap()
}

struct Fixture {
    server: MockServer,
    host: Arc<TestHost>,
    core: Arc<Core>,
    engine: Arc<Engine>,
}

async fn fixture() -> Fixture {
    let server = MockServer::start().await;
    let store = Arc::new(Store::open_in_memory().unwrap());
    store.set_me(&person("me", "Me Myself")).unwrap();
    store.upsert_people(&[person("bob", "Bob")]).unwrap();
    store.upsert_rooms(&[room("r1", "Project Alpha"), room("r2", "Lunch")]).unwrap();
    let engine = Arc::new(Engine::new(WebexClient::with_base_url("tok", server.uri()), store));
    let host = TestHost::new(engine.clone());
    let core = Arc::new(Core::new(host.clone(), Arc::new(ActivityLog::new())));
    Fixture { server, host, core, engine }
}

fn args(v: Value) -> serde_json::Map<String, Value> {
    v.as_object().cloned().unwrap()
}

fn json_body(body: Value) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_raw(body.to_string(), "application/json")
}

fn meeting_json(id: &str, title: &str, start: &str, end: &str) -> Value {
    json!({"id": id, "title": title, "start": start, "end": end, "webLink": format!("https://x/{id}"),
        "meetingSeriesId": "s1", "timezone": "Europe/Berlin"})
}

fn utc(d: u32, h: u32, m: u32) -> DateTime<Utc> {
    // 2026-12-14 is a Monday.
    Utc.with_ymd_and_hms(2026, 12, d, h, m, 0).unwrap()
}

fn sent_message_json() -> Value {
    json!({"id": "m9", "roomId": "r1", "personId": "me", "text": "Hello", "markdown": "Hello",
        "created": "2026-12-15T10:00:00.000Z"})
}

// Read tools.

#[tokio::test]
async fn list_spaces_filters_by_title() {
    let f = fixture().await;
    let all = f.core.call("list_spaces", args(json!({}))).await.unwrap();
    assert_eq!(all["spaces"].as_array().unwrap().len(), 2);
    let one = f.core.call("list_spaces", args(json!({"query": "alpha"}))).await.unwrap();
    assert_eq!(one["spaces"][0]["id"], "r1");
    assert_eq!(one["spaces"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn read_messages_uses_the_cache_and_reads_oldest_first() {
    let f = fixture().await;
    let msgs: Vec<webex_api::Message> = ["a", "b", "c"]
        .iter()
        .enumerate()
        .map(|(i, t)| {
            serde_json::from_value(json!({"id": format!("m{i}"), "roomId": "r1", "personId": "bob", "text": t,
                "created": format!("2026-12-10T10:0{i}:00.000Z")}))
            .unwrap()
        })
        .collect();
    f.engine.store.upsert_messages(&msgs).unwrap();
    let out = f.core.call("read_messages", args(json!({"space_id": "r1", "limit": 2}))).await.unwrap();
    let list = out["messages"].as_array().unwrap();
    assert_eq!(list.len(), 2);
    assert_eq!(list[0]["text"], "b");
    assert_eq!(list[1]["text"], "c");
    assert_eq!(list[1]["author"], "Bob");
    // The cache answered. The Webex server got no request.
    assert!(f.server.received_requests().await.unwrap().is_empty());
}

#[tokio::test]
async fn read_messages_loads_from_webex_when_the_cache_is_empty() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/messages"))
        .and(query_param("roomId", "r2"))
        .respond_with(json_body(json!({"items": [
            {"id": "n1", "roomId": "r2", "personId": "bob", "text": "from webex", "created": "2026-12-10T10:00:00.000Z"}]})))
        .expect(1)
        .mount(&f.server)
        .await;
    let out = f.core.call("read_messages", args(json!({"space_id": "r2"}))).await.unwrap();
    assert_eq!(out["messages"][0]["text"], "from webex");
}

#[tokio::test]
async fn search_messages_finds_cached_text() {
    let f = fixture().await;
    let m: webex_api::Message = serde_json::from_value(json!({"id": "s1", "roomId": "r1", "personId": "bob",
        "text": "the budget review is on friday", "created": "2026-12-10T10:00:00.000Z"}))
    .unwrap();
    f.engine.store.upsert_messages(&[m]).unwrap();
    let out = f.core.call("search_messages", args(json!({"query": "budget"}))).await.unwrap();
    assert_eq!(out["results"].as_array().unwrap().len(), 1);
    assert_eq!(out["results"][0]["spaceTitle"], "Project Alpha");
    assert!(!out["results"][0]["snippet"].as_str().unwrap().contains("<mark>"));
    let none = f.core.call("search_messages", args(json!({"query": "zebra"}))).await.unwrap();
    assert!(none["results"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn list_people_and_get_person_call_the_people_api() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/people"))
        .respond_with(json_body(json!({"items": [{"id": "carol", "displayName": "Carol Lee",
            "emails": ["carol@example.com"], "title": "Designer"}]})))
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people/carol"))
        .respond_with(json_body(json!({"id": "carol", "displayName": "Carol Lee",
            "emails": ["carol@example.com"], "title": "Designer", "status": "active"})))
        .mount(&f.server)
        .await;
    let list = f.core.call("list_people", args(json!({"query": "carol"}))).await.unwrap();
    assert_eq!(list["people"][0]["name"], "Carol Lee");
    let by_id = f.core.call("get_person", args(json!({"person": "carol"}))).await.unwrap();
    assert_eq!(by_id["title"], "Designer");
    let by_mail = f.core.call("get_person", args(json!({"person": "Carol@example.com"}))).await.unwrap();
    assert_eq!(by_mail["id"], "carol");
    let missing = f.core.call("get_person", args(json!({"person": "nobody@example.com"}))).await.unwrap_err();
    assert_eq!(missing.kind, ToolErrorKind::Failed);
    let short = f.core.call("list_people", args(json!({"query": "a"}))).await.unwrap_err();
    assert_eq!(short.kind, ToolErrorKind::Invalid);
}

#[tokio::test]
async fn list_meetings_sends_the_range_and_get_meeting_reads_one() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/meetings"))
        .and(query_param("meetingType", "scheduledMeeting"))
        .respond_with(json_body(json!({"items": [meeting_json("m1", "Sync", "2026-12-15T09:00:00Z", "2026-12-15T09:30:00Z")]})))
        .expect(1)
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/meetings/m1"))
        .respond_with(json_body(meeting_json("m1", "Sync", "2026-12-15T09:00:00Z", "2026-12-15T09:30:00Z")))
        .expect(1)
        .mount(&f.server)
        .await;
    let out = f
        .core
        .call("list_meetings", args(json!({"from": "2026-12-14T00:00:00Z", "to": "2026-12-20T00:00:00Z"})))
        .await
        .unwrap();
    assert_eq!(out["meetings"][0]["title"], "Sync");
    let one = f.core.call("get_meeting", args(json!({"meeting_id": "m1"}))).await.unwrap();
    assert_eq!(one["webLink"], "https://x/m1");
    let bad = f
        .core
        .call("list_meetings", args(json!({"from": "2026-12-14T00:00:00Z", "to": "2026-01-01T00:00:00Z"})))
        .await
        .unwrap_err();
    assert_eq!(bad.kind, ToolErrorKind::Invalid);
}

#[tokio::test]
async fn calendar_events_need_the_permission() {
    let f = fixture().await;
    let range = args(json!({"from": "2026-12-14T00:00:00Z", "to": "2026-12-15T00:00:00Z"}));
    let denied = f.core.call("list_calendar_events", range.clone()).await.unwrap_err();
    assert!(denied.message.contains("not allowed"));
    *f.host.calendar.lock().unwrap() = Some(vec![CalendarItem {
        title: "Dentist".into(),
        start: utc(14, 10, 0),
        end: utc(14, 11, 0),
        calendar: "Home".into(),
        join_url: None,
    }]);
    let ok = f.core.call("list_calendar_events", range).await.unwrap();
    assert_eq!(ok["events"][0]["title"], "Dentist");
}

#[tokio::test]
async fn find_free_time_uses_meetings_calendar_and_extra_busy() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/meetings"))
        .respond_with(json_body(json!({"items": [meeting_json("m1", "Sync", "2026-12-14T09:00:00Z", "2026-12-14T11:00:00Z")]})))
        .mount(&f.server)
        .await;
    *f.host.calendar.lock().unwrap() = Some(vec![CalendarItem {
        title: "Dentist".into(),
        start: utc(14, 11, 0),
        end: utc(14, 13, 0),
        calendar: "Home".into(),
        join_url: None,
    }]);
    let out = f
        .core
        .call(
            "find_free_time",
            args(json!({"from": "2026-12-14T00:00:00Z", "to": "2026-12-14T23:00:00Z",
                "duration_minutes": 60, "people": ["bob@example.com"],
                "extra_busy": [{"start": "2026-12-14T15:00:00Z", "end": "2026-12-14T17:00:00Z"}]})),
        )
        .await
        .unwrap();
    let slots = out["slots"].as_array().unwrap();
    assert_eq!(slots.len(), 1);
    assert_eq!(slots[0]["start"], "2026-12-14T13:00:00+00:00");
    assert_eq!(slots[0]["end"], "2026-12-14T15:00:00+00:00");
    assert_eq!(out["people"]["notChecked"][0], "bob@example.com");
    assert!(out["sources"]["macCalendar"].as_str().unwrap().contains("1 events"));
}

// Write tools and the approval flow.

async fn mount_send(f: &Fixture, expect: u64) {
    Mock::given(method("POST"))
        .and(path("/messages"))
        .and(body_partial_json(json!({"roomId": "r1", "markdown": "Hello"})))
        .respond_with(json_body(sent_message_json()))
        .expect(expect)
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(json_body(json!({"id": "me", "displayName": "Me Myself", "emails": ["me@example.com"]})))
        .mount(&f.server)
        .await;
}

#[tokio::test]
async fn an_approved_write_runs_once_and_shows_the_exact_action() {
    let f = fixture().await;
    mount_send(&f, 1).await;
    let out = f
        .core
        .call("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})))
        .await
        .unwrap();
    assert_eq!(out["messageId"], "m9");
    let asked = f.host.asked();
    assert_eq!(asked.len(), 1);
    assert_eq!(asked[0].tool, "send_message");
    assert!(asked[0].lines.iter().any(|l| l.label == "To" && l.value == "Project Alpha"));
    assert!(asked[0].lines.iter().any(|l| l.label == "Message" && l.value == "Hello"));
    assert_eq!(asked[0].arguments["markdown"], "Hello");
}

#[tokio::test]
async fn a_denied_write_sends_nothing() {
    let f = fixture().await;
    mount_send(&f, 0).await;
    *f.host.answer.lock().unwrap() = Decision::Denied;
    let err = f
        .core
        .call("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})))
        .await
        .unwrap_err();
    assert_eq!(err.kind, ToolErrorKind::Denied);
    assert_eq!(f.host.asked().len(), 1);
    assert_eq!(f.core.log.list()[0].outcome, Outcome::Denied);
}

async fn wait_until_asked(host: &TestHost) {
    for _ in 0..200 {
        if !host.asked().is_empty() {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    panic!("the host was never asked");
}

#[tokio::test]
async fn a_canceled_request_closes_the_question_and_sends_nothing() {
    let f = fixture().await;
    mount_send(&f, 0).await;
    *f.host.hold.lock().unwrap() = true;
    let ct = tokio_util::sync::CancellationToken::new();
    let core = f.core.clone();
    let token = ct.clone();
    let call = tokio::spawn(async move {
        core.call_with("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})), Some(&token))
            .await
    });
    wait_until_asked(&f.host).await;
    ct.cancel();
    let err = call.await.unwrap().unwrap_err();
    assert_eq!(err.kind, ToolErrorKind::Denied);
    assert!(err.message.contains("canceled"));
    // A late answer of the user changes nothing. The question is gone.
    f.host.release.notify_waiters();
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    let posts = f.server.received_requests().await.unwrap();
    assert!(posts.iter().all(|r| r.method.as_str() != "POST"));
    assert_eq!(f.core.log.list()[0].outcome, Outcome::Denied);
}

#[tokio::test]
async fn a_dropped_http_request_cancels_the_question() {
    let h = http().await;
    mount_send(&h.f, 0).await;
    *h.f.host.hold.lock().unwrap() = true;
    let client = h.client.clone();
    let req = h.post(
        Some(&h.token),
        "2025-11-25",
        json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
            "params": {"name": "send_message", "arguments": {"space_id": "r1", "markdown": "Hello"}}}),
    );
    let pending = tokio::spawn(async move {
        let _keep = client;
        req.send().await
    });
    wait_until_asked(&h.f.host).await;
    // The agent gives up.
    pending.abort();
    let _ = pending.await;
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    h.f.host.release.notify_waiters();
    tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    let posts = h.f.server.received_requests().await.unwrap();
    assert!(posts.iter().all(|r| r.method.as_str() != "POST"), "a message was sent after the agent left");
    h.server.stop().await;
}

#[tokio::test]
async fn a_timeout_counts_as_a_denial() {
    let f = fixture().await;
    mount_send(&f, 0).await;
    *f.host.answer.lock().unwrap() = Decision::TimedOut;
    let err = f
        .core
        .call("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})))
        .await
        .unwrap_err();
    assert_eq!(err.kind, ToolErrorKind::Denied);
    assert!(err.message.contains("did not answer"));
}

#[tokio::test]
async fn a_tool_that_is_off_sends_nothing_and_asks_nothing() {
    let f = fixture().await;
    mount_send(&f, 0).await;
    f.host.set_mode("send_message", ToolMode::Off);
    let err = f
        .core
        .call("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})))
        .await
        .unwrap_err();
    assert_eq!(err.kind, ToolErrorKind::Off);
    assert!(f.host.asked().is_empty());
    assert_eq!(f.core.log.list()[0].outcome, Outcome::Off);
}

#[tokio::test]
async fn always_allow_runs_without_asking() {
    let f = fixture().await;
    mount_send(&f, 1).await;
    f.host.set_mode("send_message", ToolMode::Allow);
    // An approver that said no would stop the call. It must not be asked.
    *f.host.answer.lock().unwrap() = Decision::Denied;
    f.core
        .call("send_message", args(json!({"space_id": "r1", "markdown": "Hello"})))
        .await
        .unwrap();
    assert!(f.host.asked().is_empty());
}

#[tokio::test]
async fn bad_arguments_are_refused_before_the_user_is_asked() {
    let f = fixture().await;
    mount_send(&f, 0).await;
    for bad in [
        json!({"markdown": "Hello"}),
        json!({"space_id": "r1", "email": "a@example.com", "markdown": "Hello"}),
        json!({"space_id": "r1", "markdown": "  "}),
        json!({"email": "not-an-email", "markdown": "Hello"}),
        json!({"email": "a@example.com", "markdown": "Hello", "parent_id": "m1"}),
    ] {
        let err = f.core.call("send_message", args(bad)).await.unwrap_err();
        assert_eq!(err.kind, ToolErrorKind::Invalid);
    }
    assert!(f.host.asked().is_empty());
}

#[tokio::test]
async fn send_to_a_person_starts_a_direct_space() {
    let f = fixture().await;
    Mock::given(method("POST"))
        .and(path("/messages"))
        .and(body_partial_json(json!({"toPersonEmail": "bob@example.com"})))
        .respond_with(json_body(json!({"id": "d1", "roomId": "dm", "personId": "me", "text": "Hello",
            "markdown": "Hello", "created": "2026-12-15T10:00:00.000Z"})))
        .expect(1)
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/rooms/dm"))
        .respond_with(json_body(json!({"id": "dm", "title": "Bob", "type": "direct",
            "lastActivity": "2026-12-15T10:00:00.000Z", "created": "2026-12-15T10:00:00.000Z"})))
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/memberships"))
        .respond_with(json_body(json!({"items": [{"id": "x", "roomId": "dm", "personId": "bob",
            "isModerator": false, "created": "2026-01-01T00:00:00.000Z"}]})))
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people/bob"))
        .respond_with(json_body(json!({"id": "bob", "displayName": "Bob", "emails": ["bob@example.com"]})))
        .mount(&f.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/people/me"))
        .respond_with(json_body(json!({"id": "me", "displayName": "Me Myself", "emails": ["me@example.com"]})))
        .mount(&f.server)
        .await;
    let out = f
        .core
        .call("send_message", args(json!({"email": "bob@example.com", "markdown": "Hello"})))
        .await
        .unwrap();
    assert_eq!(out["spaceId"], "dm");
    assert!(f.host.asked()[0].lines.iter().any(|l| l.value.contains("bob@example.com")));
}

#[tokio::test]
async fn schedule_meeting_posts_the_body_after_approval() {
    let f = fixture().await;
    Mock::given(method("POST"))
        .and(path("/meetings"))
        .and(body_partial_json(json!({"title": "Planning", "start": "2026-12-16T09:00:00Z",
            "end": "2026-12-16T09:30:00Z", "invitees": [{"email": "bob@example.com"}], "agenda": "Roadmap"})))
        .respond_with(json_body(meeting_json("m5", "Planning", "2026-12-16T09:00:00Z", "2026-12-16T09:30:00Z")))
        .expect(1)
        .mount(&f.server)
        .await;
    let out = f
        .core
        .call(
            "schedule_meeting",
            args(json!({"title": "Planning", "start": "2026-12-16T10:00:00+01:00", "end": "2026-12-16T10:30:00+01:00",
                "invitees": ["bob@example.com"], "agenda": "Roadmap"})),
        )
        .await
        .unwrap();
    assert_eq!(out["id"], "m5");
    let asked = f.host.asked();
    assert!(asked[0].lines.iter().any(|l| l.label == "Title" && l.value == "Planning"));
    assert!(asked[0].lines.iter().any(|l| l.label == "Invitees" && l.value == "bob@example.com"));
    assert!(asked[0].lines.iter().any(|l| l.label == "Start" && l.value.contains("09:00")));
}

#[tokio::test]
async fn schedule_meeting_denied_posts_nothing_and_a_bad_time_never_asks() {
    let f = fixture().await;
    Mock::given(method("POST")).and(path("/meetings")).respond_with(json_body(json!({}))).expect(0).mount(&f.server).await;
    *f.host.answer.lock().unwrap() = Decision::Denied;
    let ok_args = args(json!({"title": "Planning", "start": "2026-12-16T09:00:00Z", "end": "2026-12-16T09:30:00Z"}));
    assert_eq!(f.core.call("schedule_meeting", ok_args).await.unwrap_err().kind, ToolErrorKind::Denied);
    let before = f.host.asked().len();
    let bad = args(json!({"title": "Planning", "start": "2026-12-16T09:00:00Z", "end": "2026-12-16T08:00:00Z"}));
    assert_eq!(f.core.call("schedule_meeting", bad).await.unwrap_err().kind, ToolErrorKind::Invalid);
    assert_eq!(f.host.asked().len(), before);
}

#[tokio::test]
async fn update_meeting_keeps_the_length_when_only_the_start_moves() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/meetings/m1"))
        .respond_with(json_body(meeting_json("m1", "Sync", "2026-12-15T09:00:00Z", "2026-12-15T09:30:00Z")))
        .mount(&f.server)
        .await;
    Mock::given(method("PUT"))
        .and(path("/meetings/m1"))
        .and(body_partial_json(json!({"title": "Sync", "start": "2026-12-15T14:00:00Z", "end": "2026-12-15T14:30:00Z"})))
        .respond_with(json_body(meeting_json("m1", "Sync", "2026-12-15T14:00:00Z", "2026-12-15T14:30:00Z")))
        .expect(1)
        .mount(&f.server)
        .await;
    let out = f
        .core
        .call("update_meeting", args(json!({"meeting_id": "m1", "start": "2026-12-15T14:00:00Z"})))
        .await
        .unwrap();
    assert_eq!(out["start"], "2026-12-15T14:00:00+00:00");
    let lines = &f.host.asked()[0].lines;
    assert!(lines.iter().any(|l| l.label == "Now"));
    assert!(lines.iter().any(|l| l.label == "New time"));
}

#[tokio::test]
async fn update_meeting_denied_changes_nothing() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/meetings/m1"))
        .respond_with(json_body(meeting_json("m1", "Sync", "2026-12-15T09:00:00Z", "2026-12-15T09:30:00Z")))
        .mount(&f.server)
        .await;
    Mock::given(method("PUT")).and(path("/meetings/m1")).respond_with(json_body(json!({}))).expect(0).mount(&f.server).await;
    *f.host.answer.lock().unwrap() = Decision::Denied;
    let err = f
        .core
        .call("update_meeting", args(json!({"meeting_id": "m1", "title": "New"})))
        .await
        .unwrap_err();
    assert_eq!(err.kind, ToolErrorKind::Denied);
}

#[tokio::test]
async fn cancel_meeting_deletes_after_approval_only() {
    let f = fixture().await;
    Mock::given(method("GET"))
        .and(path("/meetings/m1"))
        .respond_with(json_body(meeting_json("m1", "Sync", "2026-12-15T09:00:00Z", "2026-12-15T09:30:00Z")))
        .mount(&f.server)
        .await;
    Mock::given(method("DELETE"))
        .and(path("/meetings/m1"))
        .and(query_param("sendEmail", "false"))
        .respond_with(ResponseTemplate::new(204))
        .expect(1)
        .mount(&f.server)
        .await;
    *f.host.answer.lock().unwrap() = Decision::Denied;
    let a = args(json!({"meeting_id": "m1", "send_email": false}));
    assert!(f.core.call("cancel_meeting", a.clone()).await.is_err());
    *f.host.answer.lock().unwrap() = Decision::Approved;
    let out = f.core.call("cancel_meeting", a).await.unwrap();
    assert_eq!(out["canceled"], true);
    let asked = f.host.asked();
    assert!(asked[1].lines.iter().any(|l| l.label == "Meeting" && l.value == "Sync"));
    assert!(asked[1].lines.iter().any(|l| l.label == "Webex sends cancellation emails" && l.value == "no"));
}

#[tokio::test]
async fn off_blocks_every_write_tool() {
    let f = fixture().await;
    for tool in ["send_message", "schedule_meeting", "update_meeting", "cancel_meeting"] {
        f.host.set_mode(tool, ToolMode::Off);
        let err = f.core.call(tool, args(json!({}))).await.unwrap_err();
        assert_eq!(err.kind, ToolErrorKind::Off, "{tool}");
    }
    assert!(f.server.received_requests().await.unwrap().is_empty());
    assert!(f.host.asked().is_empty());
}

#[tokio::test]
async fn a_read_tool_in_ask_mode_asks_too() {
    let f = fixture().await;
    f.host.set_mode("list_spaces", ToolMode::Ask);
    f.core.call("list_spaces", args(json!({}))).await.unwrap();
    assert_eq!(f.host.asked().len(), 1);
    *f.host.answer.lock().unwrap() = Decision::Denied;
    assert!(f.core.call("list_spaces", args(json!({}))).await.is_err());
}

#[tokio::test]
async fn without_a_login_every_tool_fails_clearly() {
    let f = fixture().await;
    *f.host.engine.lock().unwrap() = None;
    let err = f.core.call("list_spaces", args(json!({}))).await.unwrap_err();
    assert!(err.message.contains("not logged in"));
    assert_eq!(f.core.call("nope", args(json!({}))).await.unwrap_err().kind, ToolErrorKind::Invalid);
}

#[tokio::test]
async fn the_log_records_tool_arguments_and_result() {
    let f = fixture().await;
    f.core.call("list_spaces", args(json!({"query": "alpha"}))).await.unwrap();
    let e = &f.core.log.list()[0];
    assert_eq!(e.tool, "list_spaces");
    assert_eq!(e.arguments["query"], "alpha");
    assert_eq!(e.outcome, Outcome::Ok);
    assert!(e.result.contains("Project Alpha"));
}

// The server over real HTTP.

struct Http {
    base: String,
    token: String,
    tokens: Arc<TokenManager>,
    client: reqwest::Client,
    f: Fixture,
    server: crate::RunningServer,
}

async fn http() -> Http {
    let f = fixture().await;
    let tokens = Arc::new(TokenManager::new(Arc::new(MemoryTokenStore::new())));
    let token = tokens.get_or_create().unwrap();
    let server = serve(f.core.clone(), tokens.clone(), 0).await.unwrap();
    Http {
        base: format!("http://{}{}", server.addr, crate::ENDPOINT_PATH),
        token,
        tokens,
        client: reqwest::Client::builder().no_proxy().build().unwrap(),
        f,
        server,
    }
}

impl Http {
    fn post(&self, token: Option<&str>, version: &str, body: Value) -> reqwest::RequestBuilder {
        let mut r = self
            .client
            .post(&self.base)
            .header("Accept", "application/json, text/event-stream")
            .header("MCP-Protocol-Version", version)
            .json(&body);
        if let Some(t) = token {
            r = r.bearer_auth(t);
        }
        r
    }
}

fn init_body() -> Value {
    json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}}})
}

#[tokio::test]
async fn the_endpoint_needs_the_right_bearer_token() {
    let h = http().await;
    let none = h.post(None, "2025-11-25", init_body()).send().await.unwrap();
    assert_eq!(none.status(), 401);
    assert!(none.headers().get("www-authenticate").is_some());
    let wrong = h.post(Some("rxmcp_wrong"), "2025-11-25", init_body()).send().await.unwrap();
    assert_eq!(wrong.status(), 401);
    let basic = h
        .client
        .post(&h.base)
        .header("Authorization", format!("Basic {}", h.token))
        .json(&init_body())
        .send()
        .await
        .unwrap();
    assert_eq!(basic.status(), 401);
    let ok = h.post(Some(&h.token), "2025-11-25", init_body()).send().await.unwrap();
    assert_eq!(ok.status(), 200);
    let body: Value = ok.json().await.unwrap();
    assert_eq!(body["result"]["serverInfo"]["name"], "rustyex");
    // The request without a token reached no tool.
    assert!(h.f.core.log.list().is_empty());
    h.server.stop().await;
}

#[tokio::test]
async fn a_regenerated_token_replaces_the_old_one_at_once() {
    let h = http().await;
    let old = h.token.clone();
    assert_eq!(h.post(Some(&old), "2025-11-25", init_body()).send().await.unwrap().status(), 200);
    let new = h.tokens.regenerate().unwrap();
    assert_eq!(h.post(Some(&old), "2025-11-25", init_body()).send().await.unwrap().status(), 401);
    assert_eq!(h.post(Some(&new), "2025-11-25", init_body()).send().await.unwrap().status(), 200);
    h.server.stop().await;
}

#[tokio::test]
async fn unknown_paths_need_the_token_too() {
    let h = http().await;
    let url = h.base.replace("/mcp", "/other");
    assert_eq!(h.client.get(&url).send().await.unwrap().status(), 401);
    h.server.stop().await;
}

#[tokio::test]
async fn an_old_client_lists_and_calls_tools_without_a_session() {
    let h = http().await;
    let list = h
        .post(Some(&h.token), "2025-11-25", json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}))
        .send()
        .await
        .unwrap();
    assert_eq!(list.status(), 200);
    let body: Value = list.json().await.unwrap();
    let tools = body["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), crate::TOOLS.len());
    let send = tools.iter().find(|t| t["name"] == "send_message").unwrap();
    assert_eq!(send["annotations"]["readOnlyHint"], false);
    assert_eq!(send["inputSchema"]["required"][0], "markdown");
    let call = h
        .post(
            Some(&h.token),
            "2025-11-25",
            json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_spaces", "arguments": {}}}),
        )
        .send()
        .await
        .unwrap();
    let body: Value = call.json().await.unwrap();
    assert_eq!(body["result"]["isError"], false);
    assert_eq!(body["result"]["structuredContent"]["spaces"].as_array().unwrap().len(), 2);
    h.server.stop().await;
}

#[tokio::test]
async fn a_current_client_calls_tools_with_the_standard_headers() {
    let h = http().await;
    let meta = json!({"io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"}});
    let req = h
        .post(
            Some(&h.token),
            "2026-07-28",
            json!({"jsonrpc": "2.0", "id": 4, "method": "tools/call",
                "params": {"name": "list_spaces", "arguments": {"query": "lunch"}, "_meta": meta}}),
        )
        .header("Mcp-Method", "tools/call")
        .header("Mcp-Name", "list_spaces");
    let res = req.send().await.unwrap();
    let status = res.status();
    let body: Value = res.json().await.unwrap();
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["result"]["structuredContent"]["spaces"][0]["id"], "r2");
    h.server.stop().await;
}

#[tokio::test]
async fn a_tool_that_is_off_is_hidden_from_the_list_and_refused_on_call() {
    let h = http().await;
    h.f.host.set_mode("cancel_meeting", ToolMode::Off);
    let list: Value = h
        .post(Some(&h.token), "2025-11-25", json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(!list["result"]["tools"].as_array().unwrap().iter().any(|t| t["name"] == "cancel_meeting"));
    let call: Value = h
        .post(
            Some(&h.token),
            "2025-11-25",
            json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "cancel_meeting", "arguments": {"meeting_id": "m1"}}}),
        )
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(call["result"]["isError"], true);
    assert!(h.f.host.asked().is_empty());
    h.server.stop().await;
}

#[tokio::test]
async fn a_port_in_use_gives_a_clear_error() {
    let h = http().await;
    let port = h.server.addr.port();
    let err = match serve(h.f.core.clone(), h.tokens.clone(), port).await {
        Ok(_) => panic!("the port should be taken"),
        Err(e) => e,
    };
    assert!(err.contains(&port.to_string()));
    h.server.stop().await;
}

// The bridge.

async fn run_bridge(url_port: u16, token: &str, lines: &[Value]) -> Vec<Value> {
    use tokio::io::AsyncReadExt;
    let input = lines.iter().map(Value::to_string).collect::<Vec<_>>().join("\n") + "\n";
    let (mut rx, tx) = tokio::io::duplex(1 << 20);
    let cfg = BridgeConfig::local(url_port, token);
    bridge::run(cfg, tokio::io::BufReader::new(input.as_bytes()), tx).await.unwrap();
    let mut text = String::new();
    rx.read_to_string(&mut text).await.unwrap();
    text.lines().map(|l| serde_json::from_str(l).unwrap()).collect()
}

#[tokio::test]
async fn the_bridge_forwards_requests_and_drops_notifications() {
    let h = http().await;
    let out = run_bridge(
        h.server.addr.port(),
        &h.token,
        &[
            init_body(),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            json!({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "list_spaces", "arguments": {"query": "alpha"}}}),
        ],
    )
    .await;
    assert_eq!(out.len(), 2, "{out:?}");
    let init = out.iter().find(|m| m["id"] == 1).unwrap();
    assert_eq!(init["result"]["serverInfo"]["name"], "rustyex");
    let call = out.iter().find(|m| m["id"] == 2).unwrap();
    assert_eq!(call["result"]["structuredContent"]["spaces"][0]["title"], "Project Alpha");
    h.server.stop().await;
}

#[tokio::test]
async fn the_bridge_sets_the_standard_headers_for_a_current_client() {
    let h = http().await;
    let meta = json!({"io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": {"name": "test", "version": "1"}});
    let out = run_bridge(
        h.server.addr.port(),
        &h.token,
        &[json!({"jsonrpc": "2.0", "id": 5, "method": "tools/call",
            "params": {"name": "list_spaces", "arguments": {"query": "lunch"}, "_meta": meta}})],
    )
    .await;
    assert_eq!(out[0]["result"]["structuredContent"]["spaces"][0]["id"], "r2", "{out:?}");
    h.server.stop().await;
}

#[tokio::test]
async fn the_bridge_reports_a_wrong_token_and_a_missing_server() {
    let h = http().await;
    let req = json!({"jsonrpc": "2.0", "id": 7, "method": "tools/list"});
    let out = run_bridge(h.server.addr.port(), "rxmcp_wrong", std::slice::from_ref(&req)).await;
    assert_eq!(out[0]["id"], 7);
    assert!(out[0]["error"]["message"].as_str().unwrap().contains("refused the token"));
    let port = h.server.addr.port();
    h.server.stop().await;
    let out = run_bridge(port, &h.token, std::slice::from_ref(&req)).await;
    assert!(out[0]["error"]["message"].as_str().unwrap().contains("not running"));
    let out = run_bridge(port, &h.token, &[json!({"jsonrpc": "2.0", "method": "notifications/initialized"})]).await;
    assert!(out.is_empty());
}

// A real MCP client from the official SDK.

mod real_client {
    use super::*;
    use rmcp::model::{CallToolRequestParams, ProtocolVersion};
    use rmcp::service::RunningService;
    use rmcp::transport::StreamableHttpClientTransport;
    use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;
    use rmcp::{ClientLifecycleMode, ClientServiceExt, RoleClient};

    fn modes() -> Vec<(&'static str, ClientLifecycleMode)> {
        vec![
            ("discover", ClientLifecycleMode::Discover { preferred_versions: vec![ProtocolVersion::V_2026_07_28] }),
            ("initialize", ClientLifecycleMode::Initialize),
        ]
    }

    async fn exercise(client: RunningService<RoleClient, ()>, label: &str) {
        let tools = client.list_all_tools().await.unwrap_or_else(|e| panic!("{label}: {e}"));
        assert_eq!(tools.len(), crate::TOOLS.len(), "{label}");
        let out = client
            .call_tool(CallToolRequestParams::new("list_spaces").with_arguments(args(json!({"query": "lunch"}))))
            .await
            .unwrap_or_else(|e| panic!("{label}: {e}"));
        assert_eq!(out.is_error, Some(false), "{label}");
        assert_eq!(out.structured_content.unwrap()["spaces"][0]["id"], "r2", "{label}");
        client.cancel().await.unwrap();
    }

    #[tokio::test]
    async fn a_real_client_works_over_http_in_both_lifecycles() {
        for (label, mode) in modes() {
            let h = http().await;
            let cfg = StreamableHttpClientTransportConfig::with_uri(h.base.clone()).auth_header(h.token.clone());
            let client = ().serve_with_lifecycle(StreamableHttpClientTransport::from_config(cfg), mode)
                .await
                .unwrap_or_else(|e| panic!("{label}: {e}"));
            exercise(client, label).await;
            h.server.stop().await;
        }
    }

    #[tokio::test]
    async fn a_real_client_with_a_wrong_token_cannot_connect() {
        let h = http().await;
        let cfg = StreamableHttpClientTransportConfig::with_uri(h.base.clone()).auth_header("rxmcp_wrong");
        let result = ().serve_with_lifecycle(
            StreamableHttpClientTransport::from_config(cfg),
            ClientLifecycleMode::Initialize,
        )
        .await;
        assert!(result.is_err());
        h.server.stop().await;
    }

    #[tokio::test]
    async fn a_real_client_works_through_the_bridge_in_both_lifecycles() {
        for (label, mode) in modes() {
            let h = http().await;
            let (client_out, bridge_in) = tokio::io::duplex(1 << 20);
            let (bridge_out, client_in) = tokio::io::duplex(1 << 20);
            let cfg = BridgeConfig::local(h.server.addr.port(), h.token.clone());
            let bridge = tokio::spawn(bridge::run(cfg, tokio::io::BufReader::new(bridge_in), bridge_out));
            let client = ().serve_with_lifecycle((client_in, client_out), mode)
                .await
                .unwrap_or_else(|e| panic!("{label}: {e}"));
            exercise(client, label).await;
            let _ = bridge.await;
            h.server.stop().await;
        }
    }
}
