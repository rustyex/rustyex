//! Helpers shared by the store tests.

use super::*;
use chrono::TimeZone;

pub(crate) fn t(secs: i64) -> DateTime<Utc> {
    Utc.timestamp_opt(1_700_000_000 + secs, 0).unwrap()
}

pub(crate) fn person(id: &str, name: &str) -> Person {
    Person {
        id: id.into(),
        emails: vec![format!("{id}@example.com")],
        display_name: name.into(),
        nick_name: None,
        avatar: Some(format!("https://img/{id}")),
        org_id: None,
        status: None,
        ..Person::default()
    }
}

pub(crate) fn room(id: &str, title: &str, last: Option<i64>, team: Option<&str>) -> Room {
    Room {
        id: id.into(),
        title: title.into(),
        room_type: RoomType::Group,
        is_locked: false,
        is_announcement_only: false,
        description: None,
        team_id: team.map(Into::into),
        last_activity: last.map(t),
        creator_id: None,
        created: t(0),
    }
}

pub(crate) fn msg(id: &str, room: &str, who: &str, text: &str, at: i64) -> Message {
    Message {
        id: id.into(),
        room_id: room.into(),
        room_type: None,
        parent_id: None,
        text: Some(text.into()),
        markdown: None,
        html: None,
        files: vec![],
        person_id: who.into(),
        person_email: None,
        mentioned_people: vec![],
        mentioned_groups: vec![],
        created: t(at),
        updated: None,
        attachments: vec![],
    }
}

pub(crate) fn store() -> Store {
    let s = Store::open_in_memory().unwrap();
    s.set_me(&person("me", "Me Myself")).unwrap();
    s.upsert_people(&[person("bob", "Bob")]).unwrap();
    s
}

pub(crate) fn reply(id: &str, room: &str, who: &str, text: &str, at: i64, parent: &str) -> Message {
    Message {
        parent_id: Some(parent.into()),
        ..msg(id, room, who, text, at)
    }
}

pub(crate) fn room_of(s: &Store, id: &str) -> RoomView {
    s.rooms().unwrap().into_iter().find(|r| r.id == id).unwrap()
}
