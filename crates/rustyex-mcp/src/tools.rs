//! The tools. Each tool calls the engine of rustyex-core. The gate for modes and approval is here.

use crate::freetime::{self, FreeParams, Span};
use crate::log::{ActivityLog, Outcome, clip};
use crate::policy::{self, ToolMode};
use crate::{ApprovalLine, ApprovalRequest, CalendarAnswer, Decision, Host};
use chrono::{DateTime, Duration, FixedOffset, Utc};
use rustyex_core::{Engine, MeetingView, MessageView, NewMeeting, RoomView, SearchFilters};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio_util::sync::CancellationToken;

pub type Args = serde_json::Map<String, Value>;

const MAX_MESSAGE_CHARS: usize = 7000;
const MAX_TEXT_OUT: usize = 4000;
const MAX_RANGE_DAYS: i64 = 90;
/// The Webex client reads one page of meetings. A page has at most this many.
const WEBEX_PAGE: usize = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolErrorKind {
    /// The arguments are wrong.
    Invalid,
    /// The tool is off.
    Off,
    /// The user said no or did not answer.
    Denied,
    /// Webex or the app could not do it.
    Failed,
}

#[derive(Debug, Clone)]
pub struct ToolError {
    pub kind: ToolErrorKind,
    pub message: String,
}

impl std::fmt::Display for ToolError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl ToolError {
    fn new(kind: ToolErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }
    fn invalid(message: impl Into<String>) -> Self {
        Self::new(ToolErrorKind::Invalid, message)
    }
    fn failed(e: impl std::fmt::Display) -> Self {
        Self::new(ToolErrorKind::Failed, e.to_string())
    }
}

type ToolResult<T> = Result<T, ToolError>;

fn parse<T: DeserializeOwned>(args: &Args) -> ToolResult<T> {
    serde_json::from_value(Value::Object(args.clone()))
        .map_err(|e| ToolError::invalid(format!("Invalid arguments. {e}")))
}

// Argument types. The field names are the argument names.

#[derive(Deserialize)]
struct ListSpacesArgs {
    query: Option<String>,
    unread_only: Option<bool>,
    limit: Option<u32>,
}

#[derive(Deserialize)]
struct ReadMessagesArgs {
    space_id: String,
    limit: Option<u32>,
    before: Option<DateTime<Utc>>,
    include_replies: Option<bool>,
}

#[derive(Deserialize)]
struct SearchMessagesArgs {
    query: String,
    space_id: Option<String>,
    from: Option<String>,
    after: Option<String>,
    before: Option<String>,
    limit: Option<u32>,
}

#[derive(Deserialize)]
struct ListPeopleArgs {
    query: String,
}

#[derive(Deserialize)]
struct GetPersonArgs {
    person: String,
}

#[derive(Deserialize)]
struct RangeArgs {
    from: Option<DateTime<Utc>>,
    to: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
struct MeetingIdArgs {
    meeting_id: String,
}

#[derive(Deserialize)]
struct ExtraBusy {
    start: DateTime<Utc>,
    end: DateTime<Utc>,
}

#[derive(Deserialize)]
struct FindFreeArgs {
    from: DateTime<Utc>,
    to: DateTime<Utc>,
    duration_minutes: Option<u32>,
    people: Option<Vec<String>>,
    work_start: Option<String>,
    work_end: Option<String>,
    include_weekends: Option<bool>,
    max_results: Option<usize>,
    utc_offset_minutes: Option<i32>,
    extra_busy: Option<Vec<ExtraBusy>>,
}

#[derive(Deserialize)]
struct SendMessageArgs {
    space_id: Option<String>,
    email: Option<String>,
    markdown: String,
    parent_id: Option<String>,
}

#[derive(Deserialize)]
struct ScheduleArgs {
    title: String,
    start: DateTime<Utc>,
    end: DateTime<Utc>,
    timezone: Option<String>,
    agenda: Option<String>,
    invitees: Option<Vec<String>>,
    recurrence: Option<String>,
    space_id: Option<String>,
    send_email: Option<bool>,
}

#[derive(Deserialize)]
struct UpdateArgs {
    meeting_id: String,
    title: Option<String>,
    start: Option<DateTime<Utc>>,
    end: Option<DateTime<Utc>>,
    timezone: Option<String>,
    agenda: Option<String>,
    scope: Option<String>,
    send_email: Option<bool>,
}

#[derive(Deserialize)]
struct CancelArgs {
    meeting_id: String,
    scope: Option<String>,
    send_email: Option<bool>,
}

/// A call that passed the checks of its arguments.
enum Exec {
    ListSpaces(ListSpacesArgs),
    ReadMessages(ReadMessagesArgs),
    SearchMessages(SearchMessagesArgs),
    ListPeople(ListPeopleArgs),
    GetPerson(GetPersonArgs),
    ListMeetings(RangeArgs),
    GetMeeting(MeetingIdArgs),
    ListCalendar(RangeArgs),
    FindFree(FindFreeArgs),
    Send(SendMessageArgs),
    Schedule(NewMeeting),
    Update { id: String, meeting: NewMeeting },
    Cancel(CancelArgs),
}

struct Plan {
    title: String,
    lines: Vec<ApprovalLine>,
    exec: Exec,
}

fn line(label: &str, value: impl Into<String>) -> ApprovalLine {
    ApprovalLine {
        label: label.to_string(),
        value: value.into(),
    }
}

/// "Fri 18 Dec 2026 09:00 UTC+01:00".
fn local_time(t: DateTime<Utc>, offset_minutes: i32) -> String {
    let off = FixedOffset::east_opt(offset_minutes * 60).unwrap_or(FixedOffset::east_opt(0).unwrap());
    let sign = if offset_minutes < 0 { '-' } else { '+' };
    let abs = offset_minutes.abs();
    format!(
        "{} UTC{sign}{:02}:{:02}",
        t.with_timezone(&off).format("%a %d %b %Y %H:%M"),
        abs / 60,
        abs % 60
    )
}

fn space_title(engine: &Engine, id: &str) -> String {
    match engine.store.rooms() {
        Ok(rooms) => rooms
            .into_iter()
            .find(|r| r.id == id)
            .map(|r| r.title)
            .unwrap_or_else(|| format!("{id}, not in the cache")),
        Err(_) => id.to_string(),
    }
}

fn check_scope(scope: &Option<String>) -> ToolResult<()> {
    match scope.as_deref() {
        None | Some("occurrence") | Some("series") => Ok(()),
        Some(other) => Err(ToolError::invalid(format!(
            "scope must be \"occurrence\" or \"series\", not \"{other}\"."
        ))),
    }
}

fn check_emails(list: &[String]) -> ToolResult<Vec<String>> {
    let mut out = Vec::new();
    for e in list {
        let e = e.trim();
        if e.is_empty() {
            continue;
        }
        if !e.contains('@') || e.contains(' ') {
            return Err(ToolError::invalid(format!("\"{e}\" is not an email address.")));
        }
        out.push(e.to_string());
    }
    Ok(out)
}

fn clean(v: &Option<String>) -> Option<String> {
    v.as_ref().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

fn check_range(from: DateTime<Utc>, to: DateTime<Utc>) -> ToolResult<()> {
    if to <= from {
        return Err(ToolError::invalid("to must be after from."));
    }
    if to - from > Duration::days(MAX_RANGE_DAYS) {
        return Err(ToolError::invalid(format!(
            "The range is longer than {MAX_RANGE_DAYS} days."
        )));
    }
    Ok(())
}

fn range_of(r: &RangeArgs) -> ToolResult<(DateTime<Utc>, DateTime<Utc>)> {
    let now = Utc::now();
    let from = r.from.unwrap_or(now - Duration::hours(1));
    let to = r.to.unwrap_or(from + Duration::days(7));
    check_range(from, to)?;
    Ok((from, to))
}

fn message_json(m: &MessageView) -> Value {
    json!({
        "id": m.id,
        "spaceId": m.room_id,
        "threadParentId": m.parent_id,
        "author": m.author_name,
        "authorId": m.author_id,
        "time": m.created.to_rfc3339(),
        "text": clip(&m.text, MAX_TEXT_OUT),
        "edited": m.edited,
        "fromMe": m.is_mine,
        "fileCount": m.files.len(),
        "replyCount": m.reply_count,
    })
}

fn room_json(r: &RoomView) -> Value {
    json!({
        "id": r.id,
        "title": r.title,
        "kind": if r.is_direct { "direct" } else { "group" },
        "lastActivity": r.last_activity.map(|t| t.to_rfc3339()),
        "unreadCount": r.unread_count,
        "mentionCount": r.mention_count,
        "lastMessage": r.last_message,
        "lastAuthor": r.last_author,
    })
}

fn meeting_json(m: &MeetingView) -> Value {
    json!({
        "id": m.id,
        "title": m.title,
        "start": m.start.to_rfc3339(),
        "end": m.end.to_rfc3339(),
        "webLink": m.web_link,
        "host": m.host_display_name,
        "meetingNumber": m.meeting_number,
        "spaceId": m.room_id,
        "seriesId": m.series_id,
        "timezone": m.timezone,
        "recurrence": m.recurrence,
        "agenda": m.agenda,
    })
}

/// Removes the <mark> tags of a search snippet.
fn plain_snippet(s: &str) -> String {
    s.replace("<mark>", "").replace("</mark>", "")
}

static APPROVAL_COUNTER: AtomicU64 = AtomicU64::new(1);

fn approval_id() -> String {
    format!(
        "mcp-{}-{}",
        Utc::now().timestamp_millis(),
        APPROVAL_COUNTER.fetch_add(1, Ordering::Relaxed)
    )
}

/// The runner of the tools. It owns the gate. Every call passes it.
pub struct Core {
    pub host: Arc<dyn Host>,
    pub log: Arc<ActivityLog>,
}

impl Core {
    pub fn new(host: Arc<dyn Host>, log: Arc<ActivityLog>) -> Self {
        Self { host, log }
    }

    /// Runs one tool and writes the result to the activity log.
    pub async fn call(&self, tool: &str, args: Args) -> ToolResult<Value> {
        self.call_with(tool, args, None).await
    }

    /// Like `call`. When `cancel` fires while the user decides, the dialog closes and nothing runs.
    /// The server cancels it when the agent drops the request.
    pub async fn call_with(&self, tool: &str, args: Args, cancel: Option<&CancellationToken>) -> ToolResult<Value> {
        let arguments = Value::Object(args.clone());
        let result = self.run(tool, args, cancel).await;
        match &result {
            Ok(v) => {
                self.log.record(tool, &arguments, Outcome::Ok, &v.to_string());
            }
            Err(e) => {
                let outcome = match e.kind {
                    ToolErrorKind::Off => Outcome::Off,
                    ToolErrorKind::Denied => Outcome::Denied,
                    _ => Outcome::Error,
                };
                self.log.record(tool, &arguments, outcome, &e.message);
            }
        }
        result
    }

    async fn run(&self, tool: &str, args: Args, cancel: Option<&CancellationToken>) -> ToolResult<Value> {
        if policy::spec(tool).is_none() {
            return Err(ToolError::invalid(format!("Unknown tool \"{tool}\".")));
        }
        let mode = self.host.mode(tool);
        if mode == ToolMode::Off {
            return Err(ToolError::new(
                ToolErrorKind::Off,
                format!("The user turned the tool \"{tool}\" off in rustyex."),
            ));
        }
        let engine = self.host.engine().await;
        let Some(engine) = engine else {
            return Err(ToolError::failed("rustyex is not logged in to Webex."));
        };
        let offset = self.host.utc_offset_minutes();
        let plan = plan(tool, &args, &engine, offset).await?;
        if mode == ToolMode::Ask {
            let request = ApprovalRequest {
                id: approval_id(),
                tool: tool.to_string(),
                title: plan.title.clone(),
                lines: plan.lines.clone(),
                arguments: Value::Object(args.clone()),
            };
            let asking = self.host.approve(request);
            // A dropped future closes the dialog. The host does that in its own drop code.
            let decision = match cancel {
                Some(ct) => tokio::select! {
                    d = asking => d,
                    _ = ct.cancelled() => {
                        return Err(ToolError::new(
                            ToolErrorKind::Denied,
                            "The agent canceled the request before the user answered. Nothing happened.",
                        ));
                    }
                },
                None => asking.await,
            };
            match decision {
                Decision::Approved => {}
                Decision::Denied => {
                    return Err(ToolError::new(
                        ToolErrorKind::Denied,
                        "The user denied this action in rustyex.",
                    ));
                }
                Decision::TimedOut => {
                    return Err(ToolError::new(
                        ToolErrorKind::Denied,
                        "The user did not answer in rustyex in time. Nothing happened.",
                    ));
                }
            }
        }
        if cancel.is_some_and(|ct| ct.is_cancelled()) {
            return Err(ToolError::new(
                ToolErrorKind::Denied,
                "The agent canceled the request. Nothing happened.",
            ));
        }
        self.exec(plan.exec, &engine, offset).await
    }

    async fn exec(&self, exec: Exec, engine: &Arc<Engine>, offset: i32) -> ToolResult<Value> {
        match exec {
            Exec::ListSpaces(a) => list_spaces(engine, a),
            Exec::ReadMessages(a) => read_messages(engine, a).await,
            Exec::SearchMessages(a) => search_messages(engine, a),
            Exec::ListPeople(a) => {
                let people = engine.search_people(&a.query).await.map_err(ToolError::failed)?;
                let list: Vec<Value> = people
                    .iter()
                    .map(|p| {
                        json!({"id": p.id, "name": p.display_name, "email": p.email,
                            "title": p.title, "department": p.department, "status": p.status})
                    })
                    .collect();
                Ok(json!({ "people": list }))
            }
            Exec::GetPerson(a) => get_person(engine, a).await,
            Exec::ListMeetings(r) => {
                let (from, to) = range_of(&r)?;
                let list = engine
                    .meetings_in(Some(from), Some(to))
                    .await
                    .map_err(ToolError::failed)?;
                let items: Vec<Value> = list.iter().map(meeting_json).collect();
                let mut out = json!({ "from": from.to_rfc3339(), "to": to.to_rfc3339(), "meetings": items });
                if list.len() >= WEBEX_PAGE {
                    out["note"] = json!("Webex returned the first 100 meetings only. Ask for a shorter range to see more.");
                }
                Ok(out)
            }
            Exec::GetMeeting(a) => {
                let m = engine.get_meeting(&a.meeting_id).await.map_err(ToolError::failed)?;
                Ok(meeting_json(&m))
            }
            Exec::ListCalendar(r) => {
                let (from, to) = range_of(&r)?;
                match self.host.calendar(from, to).await {
                    CalendarAnswer::NotAllowed => Err(ToolError::failed(
                        "The user has not allowed rustyex to read the Mac calendar. The user can allow it in the Meetings view of rustyex.",
                    )),
                    CalendarAnswer::Events(list) => {
                        Ok(json!({ "from": from.to_rfc3339(), "to": to.to_rfc3339(), "events": list }))
                    }
                }
            }
            Exec::FindFree(a) => self.find_free(engine, a, offset).await,
            Exec::Send(a) => send_message(engine, a).await,
            Exec::Schedule(m) => {
                let v = engine.create_meeting(m).await.map_err(ToolError::failed)?;
                Ok(meeting_json(&v))
            }
            Exec::Update { id, meeting } => {
                let v = engine.update_meeting(&id, meeting).await.map_err(ToolError::failed)?;
                Ok(meeting_json(&v))
            }
            Exec::Cancel(a) => {
                engine
                    .cancel_meeting(&a.meeting_id, a.scope.as_deref(), a.send_email.unwrap_or(true))
                    .await
                    .map_err(ToolError::failed)?;
                Ok(json!({ "canceled": true, "meetingId": a.meeting_id }))
            }
        }
    }

    async fn find_free(&self, engine: &Arc<Engine>, a: FindFreeArgs, host_offset: i32) -> ToolResult<Value> {
        check_range(a.from, a.to)?;
        let duration = a.duration_minutes.unwrap_or(30);
        if !(5..=600).contains(&duration) {
            return Err(ToolError::invalid("duration_minutes must be between 5 and 600."));
        }
        let work_start = match &a.work_start {
            Some(s) => freetime::parse_hhmm(s).ok_or_else(|| ToolError::invalid("work_start must look like 09:00."))?,
            None => freetime::parse_hhmm("09:00").unwrap(),
        };
        let work_end = match &a.work_end {
            Some(s) => freetime::parse_hhmm(s).ok_or_else(|| ToolError::invalid("work_end must look like 17:00."))?,
            None => freetime::parse_hhmm("17:00").unwrap(),
        };
        if work_end <= work_start {
            return Err(ToolError::invalid("work_end must be after work_start."));
        }
        let offset_minutes = a.utc_offset_minutes.unwrap_or(host_offset);
        let offset = FixedOffset::east_opt(offset_minutes.clamp(-14 * 60, 14 * 60) * 60)
            .unwrap_or(FixedOffset::east_opt(0).unwrap());
        let people = check_emails(&a.people.clone().unwrap_or_default())?;

        let mut busy: Vec<Span> = Vec::new();
        let meetings = engine
            .meetings_in(Some(a.from), Some(a.to))
            .await
            .map_err(ToolError::failed)?;
        busy.extend(meetings.iter().map(|m| (m.start, m.end)));
        let calendar_note = match self.host.calendar(a.from, a.to).await {
            CalendarAnswer::Events(list) => {
                busy.extend(list.iter().map(|e| (e.start, e.end)));
                format!("used {} events of the Mac calendar", list.len())
            }
            CalendarAnswer::NotAllowed => "not used, the user did not allow calendar access".to_string(),
        };
        let extra = a.extra_busy.unwrap_or_default();
        busy.extend(extra.iter().map(|b| (b.start, b.end)));

        let slots = freetime::free_slots(
            &busy,
            &FreeParams {
                from: a.from,
                to: a.to,
                duration: Duration::minutes(duration as i64),
                work_start,
                work_end,
                offset,
                weekends: a.include_weekends.unwrap_or(false),
                max_results: a.max_results.unwrap_or(10).clamp(1, 100),
            },
        );
        let slots: Vec<Value> = slots
            .iter()
            .map(|(s, e)| json!({ "start": s.to_rfc3339(), "end": e.to_rfc3339() }))
            .collect();
        Ok(json!({
            "slots": slots,
            "durationMinutes": duration,
            "workingHours": format!("{}-{} at UTC offset {:+} minutes", work_start.format("%H:%M"), work_end.format("%H:%M"), offset_minutes),
            "sources": {
                "webexMeetings": if meetings.len() >= WEBEX_PAGE {
                    format!("used the first {} meetings of the user, so later meetings may be missing. Use a shorter range", meetings.len())
                } else {
                    format!("used {} meetings of the user", meetings.len())
                },
                "macCalendar": calendar_note,
                "extraBusy": extra.len(),
            },
            "people": {
                "checked": ["the user"],
                "notChecked": people,
                "note": "Webex gives rustyex only the meetings of the user. The slots are free for the user. The listed people are not checked. Pass their busy times in extra_busy when you know them.",
            },
        }))
    }
}

fn list_spaces(engine: &Engine, a: ListSpacesArgs) -> ToolResult<Value> {
    let limit = a.limit.unwrap_or(50).clamp(1, 200) as usize;
    let query = a.query.as_deref().map(|q| q.trim().to_lowercase()).filter(|q| !q.is_empty());
    let unread_only = a.unread_only.unwrap_or(false);
    let rooms = engine.store.rooms().map_err(ToolError::failed)?;
    let list: Vec<Value> = rooms
        .iter()
        .filter(|r| query.as_ref().is_none_or(|q| r.title.to_lowercase().contains(q)))
        .filter(|r| !unread_only || r.unread_count > 0)
        .take(limit)
        .map(room_json)
        .collect();
    Ok(json!({ "spaces": list }))
}

async fn read_messages(engine: &Engine, a: ReadMessagesArgs) -> ToolResult<Value> {
    let limit = a.limit.unwrap_or(20).clamp(1, 50);
    let replies = a.include_replies.unwrap_or(false);
    let mut list = engine
        .store
        .timeline(&a.space_id, a.before, limit, replies)
        .map_err(ToolError::failed)?;
    if list.is_empty() {
        list = engine
            .load_older(&a.space_id, a.before, replies)
            .await
            .map_err(ToolError::failed)?;
    }
    list.sort_by(|x, y| x.created.cmp(&y.created).then_with(|| x.id.cmp(&y.id)));
    let skip = list.len().saturating_sub(limit as usize);
    let items: Vec<Value> = list.iter().skip(skip).map(message_json).collect();
    Ok(json!({ "spaceId": a.space_id, "messages": items }))
}

fn search_messages(engine: &Engine, a: SearchMessagesArgs) -> ToolResult<Value> {
    let limit = a.limit.unwrap_or(20).clamp(1, 50);
    let filters = SearchFilters {
        from: clean(&a.from),
        room_id: clean(&a.space_id),
        after: clean(&a.after),
        before: clean(&a.before),
        ..SearchFilters::default()
    };
    let hits = engine.store.search(&a.query, &filters, limit).map_err(ToolError::failed)?;
    let items: Vec<Value> = hits
        .iter()
        .map(|h| {
            let mut m = message_json(&h.message);
            m["spaceTitle"] = json!(h.room_title);
            m["snippet"] = json!(plain_snippet(&h.snippet));
            m
        })
        .collect();
    Ok(json!({ "results": items }))
}

async fn get_person(engine: &Engine, a: GetPersonArgs) -> ToolResult<Value> {
    let who = a.person.trim();
    let id = if who.contains('@') {
        let found = engine.search_people(who).await.map_err(ToolError::failed)?;
        found
            .into_iter()
            .find(|p| p.email.as_deref().is_some_and(|e| e.eq_ignore_ascii_case(who)))
            .map(|p| p.id)
            .ok_or_else(|| ToolError::failed("No person with this email."))?
    } else {
        who.to_string()
    };
    let p = engine.person_profile(&id).await.map_err(ToolError::failed)?;
    Ok(json!({
        "id": p.id,
        "name": p.display_name,
        "emails": p.emails,
        "title": p.title,
        "department": p.department,
        "status": p.status,
        "lastActivity": p.last_activity,
        "personalRoomLink": p.personal_room_link,
    }))
}

async fn send_message(engine: &Engine, a: SendMessageArgs) -> ToolResult<Value> {
    if let Some(space) = clean(&a.space_id) {
        let m = engine
            .send(&space, clean(&a.parent_id).as_deref(), &a.markdown)
            .await
            .map_err(ToolError::failed)?;
        return Ok(json!({ "sent": true, "messageId": m.id, "spaceId": m.room_id, "time": m.created.to_rfc3339() }));
    }
    let email = clean(&a.email).unwrap_or_default();
    let room = engine.start_direct(&email, &a.markdown).await.map_err(ToolError::failed)?;
    Ok(json!({ "sent": true, "spaceId": room.id, "direct": true }))
}

/// Checks the arguments and describes the action for the user.
async fn plan(tool: &str, args: &Args, engine: &Arc<Engine>, offset: i32) -> ToolResult<Plan> {
    match tool {
        "list_spaces" => Ok(read_plan("List the spaces", args, Exec::ListSpaces(parse(args)?))),
        "read_messages" => {
            let a: ReadMessagesArgs = parse(args)?;
            let title = format!("Read messages of {}", space_title(engine, &a.space_id));
            Ok(read_plan(&title, args, Exec::ReadMessages(a)))
        }
        "search_messages" => {
            let a: SearchMessagesArgs = parse(args)?;
            if a.query.trim().is_empty() {
                return Err(ToolError::invalid("query is empty."));
            }
            Ok(read_plan("Search messages", args, Exec::SearchMessages(a)))
        }
        "list_people" => {
            let a: ListPeopleArgs = parse(args)?;
            if a.query.trim().chars().count() < 2 {
                return Err(ToolError::invalid("query needs at least 2 characters."));
            }
            Ok(read_plan("Search people", args, Exec::ListPeople(a)))
        }
        "get_person" => Ok(read_plan("Look up a person", args, Exec::GetPerson(parse(args)?))),
        "list_meetings" => Ok(read_plan("List meetings", args, Exec::ListMeetings(parse(args)?))),
        "get_meeting" => Ok(read_plan("Read a meeting", args, Exec::GetMeeting(parse(args)?))),
        "list_calendar_events" => Ok(read_plan("List Mac calendar events", args, Exec::ListCalendar(parse(args)?))),
        "find_free_time" => Ok(read_plan("Find free time", args, Exec::FindFree(parse(args)?))),
        "send_message" => {
            let a: SendMessageArgs = parse(args)?;
            let space = clean(&a.space_id);
            let email = clean(&a.email);
            let to = match (&space, &email) {
                (Some(s), None) => space_title(engine, s),
                (None, Some(e)) => {
                    check_emails(std::slice::from_ref(e))?;
                    format!("{e}, as a direct message")
                }
                _ => return Err(ToolError::invalid("Give either space_id or email.")),
            };
            if a.markdown.trim().is_empty() {
                return Err(ToolError::invalid("markdown is empty."));
            }
            // A direct message has no thread. The approval must not show a thread that the call ignores.
            if space.is_none() && clean(&a.parent_id).is_some() {
                return Err(ToolError::invalid("parent_id works only with space_id."));
            }
            if a.markdown.chars().count() > MAX_MESSAGE_CHARS {
                return Err(ToolError::invalid(format!(
                    "The message is longer than {MAX_MESSAGE_CHARS} characters."
                )));
            }
            let mut lines = vec![line("To", to)];
            if let Some(p) = clean(&a.parent_id) {
                lines.push(line("Reply in thread", p));
            }
            lines.push(line("Message", a.markdown.clone()));
            Ok(Plan {
                title: "An AI agent wants to send a message as you.".into(),
                lines,
                exec: Exec::Send(a),
            })
        }
        "schedule_meeting" => {
            let a: ScheduleArgs = parse(args)?;
            if a.title.trim().is_empty() {
                return Err(ToolError::invalid("title is empty."));
            }
            if a.end <= a.start {
                return Err(ToolError::invalid("end must be after start."));
            }
            let invitees = check_emails(&a.invitees.clone().unwrap_or_default())?;
            let send_email = a.send_email.unwrap_or(true);
            let mut lines = vec![
                line("Title", a.title.trim()),
                line("Start", local_time(a.start, offset)),
                line("End", local_time(a.end, offset)),
            ];
            if let Some(tz) = clean(&a.timezone) {
                lines.push(line("Time zone", tz));
            }
            if let Some(r) = clean(&a.recurrence) {
                lines.push(line("Repeats", r));
            }
            lines.push(line(
                "Invitees",
                if invitees.is_empty() { "nobody".to_string() } else { invitees.join(", ") },
            ));
            if let Some(g) = clean(&a.agenda) {
                lines.push(line("Agenda", g));
            }
            if let Some(s) = clean(&a.space_id) {
                lines.push(line("Space", space_title(engine, &s)));
            }
            lines.push(line("Webex sends invitations", if send_email { "yes" } else { "no" }));
            let meeting = NewMeeting {
                title: a.title.trim().to_string(),
                start: a.start,
                end: a.end,
                timezone: clean(&a.timezone),
                recurrence: clean(&a.recurrence),
                agenda: clean(&a.agenda),
                room_id: clean(&a.space_id),
                invitees,
                scope: None,
                send_email: Some(send_email),
            };
            Ok(Plan {
                title: "An AI agent wants to schedule a meeting.".into(),
                lines,
                exec: Exec::Schedule(meeting),
            })
        }
        "update_meeting" => {
            let a: UpdateArgs = parse(args)?;
            check_scope(&a.scope)?;
            let cur = engine.get_meeting(&a.meeting_id).await.map_err(ToolError::failed)?;
            let start = a.start.unwrap_or(cur.start);
            let end = match (a.start, a.end) {
                (_, Some(e)) => e,
                (Some(s), None) => s + (cur.end - cur.start),
                (None, None) => cur.end,
            };
            if end <= start {
                return Err(ToolError::invalid("end must be after start."));
            }
            let title = clean(&a.title).unwrap_or_else(|| cur.title.clone());
            let agenda = clean(&a.agenda).or_else(|| cur.agenda.clone());
            let timezone = clean(&a.timezone).or_else(|| cur.timezone.clone());
            let mut lines = vec![line("Meeting", cur.title.clone())];
            if title != cur.title {
                lines.push(line("New title", title.clone()));
            }
            if start != cur.start || end != cur.end {
                lines.push(line("Now", format!("{} to {}", local_time(cur.start, offset), local_time(cur.end, offset))));
                lines.push(line("New time", format!("{} to {}", local_time(start, offset), local_time(end, offset))));
            }
            if agenda != cur.agenda {
                lines.push(line("New agenda", agenda.clone().unwrap_or_default()));
            }
            if timezone != cur.timezone {
                lines.push(line("New time zone", timezone.clone().unwrap_or_default()));
            }
            lines.push(line("Applies to", a.scope.clone().unwrap_or_else(|| "occurrence".into())));
            let meeting = NewMeeting {
                title,
                start,
                end,
                timezone,
                recurrence: cur.recurrence.clone(),
                agenda,
                room_id: cur.room_id.clone(),
                invitees: Vec::new(),
                scope: a.scope.clone(),
                send_email: Some(a.send_email.unwrap_or(true)),
            };
            Ok(Plan {
                title: "An AI agent wants to change a meeting.".into(),
                lines,
                exec: Exec::Update { id: a.meeting_id, meeting },
            })
        }
        "cancel_meeting" => {
            let a: CancelArgs = parse(args)?;
            check_scope(&a.scope)?;
            let mut lines = Vec::new();
            match engine.get_meeting(&a.meeting_id).await {
                Ok(m) => {
                    lines.push(line("Meeting", m.title.clone()));
                    lines.push(line("When", format!("{} to {}", local_time(m.start, offset), local_time(m.end, offset))));
                }
                Err(_) => lines.push(line("Meeting id", a.meeting_id.clone())),
            }
            lines.push(line("Applies to", a.scope.clone().unwrap_or_else(|| "occurrence".into())));
            lines.push(line("Webex sends cancellation emails", if a.send_email.unwrap_or(true) { "yes" } else { "no" }));
            Ok(Plan {
                title: "An AI agent wants to cancel a meeting.".into(),
                lines,
                exec: Exec::Cancel(a),
            })
        }
        other => Err(ToolError::invalid(format!("Unknown tool \"{other}\"."))),
    }
}

/// The plan of a read tool. The lines list the arguments.
fn read_plan(title: &str, args: &Args, exec: Exec) -> Plan {
    let lines = args
        .iter()
        .map(|(k, v)| {
            let text = match v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            line(k, clip(&text, 300))
        })
        .collect();
    Plan {
        title: format!("An AI agent wants to do this: {title}."),
        lines,
        exec,
    }
}

fn obj(props: Value, required: &[&str]) -> Value {
    json!({ "type": "object", "properties": props, "required": required })
}

/// The JSON schema of the arguments of a tool.
pub fn tool_schema(name: &str) -> Value {
    let time = |d: &str| json!({ "type": "string", "format": "date-time", "description": d });
    let text = |d: &str| json!({ "type": "string", "description": d });
    let int = |d: &str| json!({ "type": "integer", "description": d });
    match name {
        "list_spaces" => obj(
            json!({
                "query": text("Part of the title of the space."),
                "unread_only": { "type": "boolean", "description": "Only spaces with unread messages." },
                "limit": int("At most this many spaces. Default 50, maximum 200."),
            }),
            &[],
        ),
        "read_messages" => obj(
            json!({
                "space_id": text("The id of the space from list_spaces."),
                "limit": int("At most this many messages. Default 20, maximum 50."),
                "before": time("Only messages before this time."),
                "include_replies": { "type": "boolean", "description": "Also return thread replies." },
            }),
            &["space_id"],
        ),
        "search_messages" => obj(
            json!({
                "query": text("The search text."),
                "space_id": text("Search only this space."),
                "from": text("Part of the name or email of the author."),
                "after": text("A day like 2026-12-01 or an RFC 3339 time."),
                "before": text("A day like 2026-12-31 or an RFC 3339 time."),
                "limit": int("At most this many results. Default 20, maximum 50."),
            }),
            &["query"],
        ),
        "list_people" => obj(json!({ "query": text("A name or an email. At least 2 characters.") }), &["query"]),
        "get_person" => obj(json!({ "person": text("A person id or an email address.") }), &["person"]),
        "list_meetings" => obj(
            json!({
                "from": time("Start of the range. Default is one hour ago."),
                "to": time("End of the range. Default is 7 days after from. The range has at most 90 days."),
            }),
            &[],
        ),
        "get_meeting" => obj(json!({ "meeting_id": text("The id of the meeting from list_meetings.") }), &["meeting_id"]),
        "list_calendar_events" => obj(
            json!({
                "from": time("Start of the range. Default is one hour ago."),
                "to": time("End of the range. Default is 7 days after from. The range has at most 90 days."),
            }),
            &[],
        ),
        "find_free_time" => obj(
            json!({
                "from": time("Start of the range."),
                "to": time("End of the range. The range has at most 90 days."),
                "duration_minutes": int("Length of the slot. Default 30."),
                "people": { "type": "array", "items": { "type": "string" }, "description": "Emails of the other people. rustyex cannot see their calendars and lists them as not checked." },
                "work_start": text("Start of the working day like 09:00. Default 09:00."),
                "work_end": text("End of the working day like 17:00. Default 17:00."),
                "include_weekends": { "type": "boolean", "description": "Also offer Saturday and Sunday." },
                "max_results": int("At most this many slots. Default 10."),
                "utc_offset_minutes": int("Time zone for the working hours as minutes from UTC. Default is the time zone of the Mac."),
                "extra_busy": {
                    "type": "array",
                    "description": "Busy times that you know from another source.",
                    "items": obj(json!({ "start": time("Start."), "end": time("End.") }), &["start", "end"]),
                },
            }),
            &["from", "to"],
        ),
        "send_message" => obj(
            json!({
                "space_id": text("The id of the space. Use this or email."),
                "email": text("Email of a person for a direct message. Use this or space_id."),
                "markdown": text("The text of the message in Markdown."),
                "parent_id": text("The id of a message to reply to in its thread. Only with space_id."),
            }),
            &["markdown"],
        ),
        "schedule_meeting" => obj(
            json!({
                "title": text("The title of the meeting."),
                "start": time("Start of the meeting."),
                "end": time("End of the meeting."),
                "timezone": text("IANA time zone such as Europe/Berlin."),
                "agenda": text("The agenda."),
                "invitees": { "type": "array", "items": { "type": "string" }, "description": "Email addresses of the invitees." },
                "recurrence": text("RFC 2445 rule such as FREQ=WEEKLY;COUNT=4. Empty means one meeting."),
                "space_id": text("Link the meeting to this space."),
                "send_email": { "type": "boolean", "description": "Webex mails the invitees. Default true." },
            }),
            &["title", "start", "end"],
        ),
        "update_meeting" => obj(
            json!({
                "meeting_id": text("The id of the meeting."),
                "title": text("A new title."),
                "start": time("A new start. The end moves with it unless you give end."),
                "end": time("A new end."),
                "timezone": text("A new IANA time zone."),
                "agenda": text("A new agenda."),
                "scope": { "type": "string", "enum": ["occurrence", "series"], "description": "For a recurring meeting. Default occurrence." },
                "send_email": { "type": "boolean", "description": "Webex mails the invitees. Default true." },
            }),
            &["meeting_id"],
        ),
        "cancel_meeting" => obj(
            json!({
                "meeting_id": text("The id of the meeting."),
                "scope": { "type": "string", "enum": ["occurrence", "series"], "description": "For a recurring meeting. Default occurrence." },
                "send_email": { "type": "boolean", "description": "Webex mails the invitees. Default true." },
            }),
            &["meeting_id"],
        ),
        _ => obj(json!({}), &[]),
    }
}
