//! Messages, timelines and threads.

use super::read::THREAD_UNREAD;
use super::*;

pub(super) const MSG_COLS: &str = "m.id, m.room_id, m.parent_id, m.person_id, \
    COALESCE(p.display_name, m.person_email, m.person_id), p.avatar, m.text, m.html, m.files, \
    m.created, m.updated, \
    COALESCE(m.person_id = (SELECT person_id FROM me), 0), \
    (SELECT COUNT(*) FROM messages c WHERE c.parent_id = m.id), \
    EXISTS (SELECT 1 FROM json_each(m.mentioned_people) j \
      WHERE j.value = 'all' OR j.value = (SELECT person_id FROM me))";

pub(super) const MSG_FROM: &str = "messages m LEFT JOIN people p ON p.id = m.person_id";

pub(super) fn msg_from_row(row: &Row<'_>) -> rusqlite::Result<MessageView> {
    let files: String = row.get(8)?;
    let updated: Option<i64> = row.get(10)?;
    Ok(MessageView {
        id: row.get(0)?,
        room_id: row.get(1)?,
        parent_id: row.get(2)?,
        author_id: row.get(3)?,
        author_name: row.get(4)?,
        author_avatar: row.get(5)?,
        text: row.get(6)?,
        html: row.get(7)?,
        files: serde_json::from_str(&files).unwrap_or_default(),
        created: from_ms(row.get(9)?),
        edited: updated.is_some(),
        is_mine: row.get::<_, i64>(11)? != 0,
        reply_count: row.get::<_, i64>(12)? as u32,
        mentions_me: row.get::<_, i64>(13)? != 0,
        thread_unread: 0,
        last_reply_at: None,
        last_reply_author: None,
        last_reply_preview: None,
        reply_authors: Vec::new(),
        parent_author: None,
        parent_preview: None,
    })
}

/// Fills the thread fields of parents and the parent fields of replies.
pub(super) fn decorate(conn: &Connection, msgs: &mut [MessageView]) -> Result<()> {
    for m in msgs.iter_mut() {
        if m.reply_count > 0 {
            fill_thread(conn, m)?;
        }
        if let Some(parent_id) = m.parent_id.clone() {
            let parent = conn
                .query_row(
                    "SELECT COALESCE(p.display_name, m.person_email, m.person_id), m.text, m.files
                     FROM messages m LEFT JOIN people p ON p.id = m.person_id WHERE m.id = ?1",
                    [&parent_id],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    },
                )
                .optional()?;
            if let Some((author, text, files)) = parent {
                m.parent_author = Some(author);
                m.parent_preview = Some(plain_preview(&text, files != "[]" && !files.is_empty()));
            }
        }
    }
    Ok(())
}

pub(super) fn fill_thread(conn: &Connection, m: &mut MessageView) -> Result<()> {
    let unread_sql =
        format!("SELECT COUNT(*) FROM messages m WHERE m.parent_id = ?1 AND {THREAD_UNREAD}");
    m.thread_unread = conn.query_row(&unread_sql, [&m.id], |r| r.get::<_, i64>(0))? as u32;
    let last = conn
        .query_row(
            "SELECT m.created, COALESCE(p.display_name, m.person_email, m.person_id), m.text, m.files
             FROM messages m LEFT JOIN people p ON p.id = m.person_id
             WHERE m.parent_id = ?1 ORDER BY m.created DESC, m.id DESC LIMIT 1",
            [&m.id],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?)),
        )
        .optional()?;
    if let Some((at, author, text, files)) = last {
        m.last_reply_at = Some(from_ms(at));
        m.last_reply_author = Some(author);
        m.last_reply_preview = Some(plain_preview(&text, files != "[]" && !files.is_empty()));
    }
    let mut st = conn.prepare(
        "SELECT m.person_id, COALESCE(p.display_name, m.person_email, m.person_id), p.avatar, MAX(m.created) AS last
         FROM messages m LEFT JOIN people p ON p.id = m.person_id
         WHERE m.parent_id = ?1 GROUP BY m.person_id ORDER BY last DESC, m.person_id ASC LIMIT 3",
    )?;
    let rows = st.query_map([&m.id], |r| {
        Ok(ReplyAuthor {
            id: r.get(0)?,
            name: r.get(1)?,
            avatar: r.get(2)?,
        })
    })?;
    m.reply_authors = rows.collect::<rusqlite::Result<_>>()?;
    Ok(())
}

/// Turns message markdown into one line of plain text for the room list, at most 140 chars.
pub fn plain_preview(markdown: &str, has_files: bool) -> String {
    let mut out = String::new();
    let mut rest = markdown;
    while let Some(start) = rest.find('<') {
        out.push_str(&rest[..start]);
        let tail = &rest[start..];
        match tail.find('>') {
            Some(end) if tail.starts_with("<@") => {
                let inner = &tail[2..end];
                match inner.split_once('|') {
                    Some((_, name)) => out.push_str(&format!("@{name}")),
                    None => {
                        out.push_str(&format!("@{}", inner.rsplit(':').next().unwrap_or(inner)))
                    }
                }
                rest = &tail[end + 1..];
            }
            _ => {
                out.push('<');
                rest = &tail[1..];
            }
        }
    }
    out.push_str(rest);
    // Links: [text](url) becomes text.
    let mut text = String::new();
    let mut rest = out.as_str();
    while let Some(open) = rest.find('[') {
        let tail = &rest[open..];
        if let Some(mid) = tail.find("](")
            && let Some(close) = tail[mid..].find(')')
        {
            text.push_str(&rest[..open]);
            text.push_str(&tail[1..mid]);
            rest = &tail[mid + close + 1..];
            continue;
        }
        text.push_str(&rest[..=open]);
        rest = &tail[1..];
    }
    text.push_str(rest);
    let cleaned: String = text.chars().filter(|c| !matches!(c, '*' | '`')).collect();
    let words: Vec<&str> = cleaned
        .split_whitespace()
        .map(|w| w.trim_start_matches(['#', '>']))
        .filter(|w| !w.is_empty())
        .collect();
    let line = words.join(" ");
    if line.is_empty() {
        return if has_files {
            "Sent a file".to_string()
        } else {
            String::new()
        };
    }
    if line.chars().count() <= 140 {
        return line;
    }
    let mut cut: String = line.chars().take(139).collect();
    cut.push('…');
    cut
}

impl Store {
    pub fn upsert_messages(&self, messages: &[Message]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        {
            let mut st = tx.prepare(
                "INSERT INTO messages (id, room_id, parent_id, person_id, person_email, text, html, files, created, updated, mentioned_people, attachments)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(id) DO UPDATE SET room_id = excluded.room_id, parent_id = excluded.parent_id,
                   person_id = excluded.person_id, person_email = excluded.person_email,
                   text = excluded.text, html = excluded.html, files = excluded.files,
                   created = excluded.created, updated = excluded.updated,
                   mentioned_people = excluded.mentioned_people,
                   attachments = COALESCE(excluded.attachments, messages.attachments)",
            )?;
            for m in messages {
                let mentioned: Vec<&String> = m
                    .mentioned_people
                    .iter()
                    .chain(&m.mentioned_groups)
                    .collect();
                let mentioned = serde_json::to_string(&mentioned).unwrap_or_else(|_| "[]".into());
                let text = m.markdown.as_deref().or(m.text.as_deref()).unwrap_or("");
                let files = serde_json::to_string(&m.files).unwrap_or_else(|_| "[]".into());
                st.execute(params![
                    m.id,
                    m.room_id,
                    m.parent_id,
                    m.person_id,
                    m.person_email,
                    text,
                    m.html,
                    files,
                    ms(m.created),
                    m.updated.map(ms),
                    mentioned,
                    // A message without attachments keeps the ones that an earlier sync saved.
                    (!m.attachments.is_empty())
                        .then(|| serde_json::to_string(&m.attachments).unwrap_or_default())
                ])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    pub fn delete_message(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM messages WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Top level messages of a room, oldest first, at most `limit`, before the optional timestamp.
    pub fn messages(
        &self,
        room_id: &str,
        before: Option<DateTime<Utc>>,
        limit: u32,
    ) -> Result<Vec<MessageView>> {
        self.timeline(room_id, before, limit, false)
    }

    /// Like `messages`. With `with_replies` the thread replies of the room are part of the list.
    pub fn timeline(
        &self,
        room_id: &str,
        before: Option<DateTime<Utc>>,
        limit: u32,
        with_replies: bool,
    ) -> Result<Vec<MessageView>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT {MSG_COLS} FROM {MSG_FROM}
             WHERE m.room_id = ?1 AND (m.parent_id IS NULL OR ?4) AND (?2 IS NULL OR m.created < ?2)
             ORDER BY m.created DESC, m.id DESC LIMIT ?3"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map(
            params![room_id, before.map(ms), limit, with_replies],
            msg_from_row,
        )?;
        let mut out: Vec<MessageView> = rows.collect::<rusqlite::Result<_>>()?;
        out.reverse();
        decorate(&conn, &mut out)?;
        Ok(out)
    }

    /// Every cached message of a room, replies included, oldest first. Used by the export.
    pub fn all_messages(&self, room_id: &str) -> Result<Vec<MessageView>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT {MSG_COLS} FROM {MSG_FROM} WHERE m.room_id = ?1 ORDER BY m.created ASC, m.id ASC"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map([room_id], msg_from_row)?;
        let mut out: Vec<MessageView> = rows.collect::<rusqlite::Result<_>>()?;
        decorate(&conn, &mut out)?;
        Ok(out)
    }

    /// Replies to one parent message, oldest first.
    pub fn thread(&self, parent_id: &str) -> Result<Vec<MessageView>> {
        let conn = self.lock();
        let sql = format!(
            "SELECT {MSG_COLS} FROM {MSG_FROM} WHERE m.parent_id = ?1 ORDER BY m.created ASC, m.id ASC"
        );
        let mut st = conn.prepare(&sql)?;
        let rows = st.query_map([parent_id], msg_from_row)?;
        let mut out: Vec<MessageView> = rows.collect::<rusqlite::Result<_>>()?;
        decorate(&conn, &mut out)?;
        Ok(out)
    }

    /// One message by id.
    pub fn message(&self, id: &str) -> Result<Option<MessageView>> {
        let conn = self.lock();
        let sql = format!("SELECT {MSG_COLS} FROM {MSG_FROM} WHERE m.id = ?1");
        let Some(found) = conn.query_row(&sql, [id], msg_from_row).optional()? else {
            return Ok(None);
        };
        let mut out = [found];
        decorate(&conn, &mut out)?;
        let [found] = out;
        Ok(Some(found))
    }

    /// Threads with replies in all rooms. Threads with unread replies come first,
    /// then the newest activity. At most `limit` threads.
    pub fn threads(&self, limit: u32) -> Result<Vec<ThreadView>> {
        let ids: Vec<(String, i64)> = {
            let conn = self.lock();
            let mut st = conn.prepare(
                "SELECT p.id, MAX(c.created) AS last
                 FROM messages p JOIN messages c ON c.parent_id = p.id
                 WHERE p.parent_id IS NULL GROUP BY p.id ORDER BY last DESC, p.id DESC LIMIT 500",
            )?;
            let rows = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<rusqlite::Result<_>>()?
        };
        let mut out = Vec::new();
        for (id, last) in ids {
            let Some(parent) = self.message(&id)? else {
                continue;
            };
            let room_title = self
                .room_brief(&parent.room_id)?
                .map(|b| b.0)
                .unwrap_or_default();
            let mut replies = self.thread(&id)?;
            let keep_from = replies.len().saturating_sub(3);
            replies.drain(..keep_from);
            out.push(ThreadView {
                parent,
                room_title,
                last_activity: from_ms(last),
                replies,
            });
        }
        out.sort_by(|a, b| {
            (b.parent.thread_unread > 0)
                .cmp(&(a.parent.thread_unread > 0))
                .then_with(|| b.last_activity.cmp(&a.last_activity))
                .then_with(|| a.parent.id.cmp(&b.parent.id))
        });
        out.truncate(limit as usize);
        Ok(out)
    }

    /// Newest cached message time of a room, used for incremental sync.
    pub fn latest_message_time(&self, room_id: &str) -> Result<Option<DateTime<Utc>>> {
        let conn = self.lock();
        let v: Option<i64> = conn.query_row(
            "SELECT MAX(created) FROM messages WHERE room_id = ?1",
            [room_id],
            |r| r.get(0),
        )?;
        Ok(v.map(from_ms))
    }
}

/// Attachments of cached messages. Cards of bots come from GET /messages (S13).
impl Store {
    /// Saves the attachments of messages. An empty list clears the column. Unknown ids are skipped.
    pub fn set_attachments(&self, items: &[(String, Vec<serde_json::Value>)]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        {
            let mut st = tx.prepare("UPDATE messages SET attachments = ?2 WHERE id = ?1")?;
            for (id, list) in items {
                let json = if list.is_empty() {
                    None
                } else {
                    serde_json::to_string(list).ok()
                };
                st.execute(params![id, json])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Messages of a room that have attachments, oldest first. Each entry is the id and the raw attachments.
    pub fn room_attachments(&self, room_id: &str) -> Result<Vec<(String, Vec<serde_json::Value>)>> {
        let conn = self.lock();
        let mut st = conn.prepare(
            "SELECT id, attachments FROM messages WHERE room_id = ?1 AND attachments IS NOT NULL ORDER BY created, id",
        )?;
        let rows = st.query_map([room_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?;
        let mut out = Vec::new();
        for row in rows {
            let (id, json) = row?;
            let list: Vec<serde_json::Value> = serde_json::from_str(&json).unwrap_or_default();
            if !list.is_empty() {
                out.push((id, list));
            }
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::testutil::*;

    #[test]
    fn upsert_updates_rows() {
        let s = store();
        s.upsert_rooms(&[room("r1", "Old", Some(1), None)]).unwrap();
        s.upsert_rooms(&[room("r1", "New", Some(5), None)]).unwrap();
        let rooms = s.rooms().unwrap();
        assert_eq!(rooms.len(), 1);
        assert_eq!(rooms[0].title, "New");
        assert_eq!(rooms[0].last_activity, Some(t(5)));

        s.upsert_messages(&[msg("m1", "r1", "bob", "hello", 1)])
            .unwrap();
        let mut edited = msg("m1", "r1", "bob", "hello", 1);
        edited.markdown = Some("**hello** world".into());
        edited.updated = Some(t(2));
        s.upsert_messages(&[edited]).unwrap();
        let ms = s.messages("r1", None, 10).unwrap();
        assert_eq!(ms.len(), 1);
        assert_eq!(ms[0].text, "**hello** world");
        assert!(ms[0].edited);
    }

    #[test]
    fn message_view_fields() {
        let s = store();
        s.upsert_rooms(&[room("r1", "Room", Some(1), None)])
            .unwrap();
        let mut a = msg("m1", "r1", "bob", "plain", 1);
        a.markdown = Some("md".into());
        let mut b = msg("m2", "r1", "ghost", "from ghost", 2);
        b.person_email = Some("ghost@example.com".into());
        let mut c = msg("m3", "r1", "me", "mine", 3);
        c.text = None;
        c.files = vec!["https://f/1".into()];
        s.upsert_messages(&[a, b, c]).unwrap();
        let v = s.messages("r1", None, 10).unwrap();
        assert_eq!(
            v.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["m1", "m2", "m3"]
        );
        assert_eq!(v[0].text, "md");
        assert_eq!(v[0].author_name, "Bob");
        assert_eq!(v[0].author_avatar.as_deref(), Some("https://img/bob"));
        assert!(!v[0].is_mine);
        assert_eq!(v[1].author_name, "ghost@example.com");
        assert_eq!(v[2].text, "");
        assert!(v[2].is_mine);
        assert_eq!(v[2].files, vec!["https://f/1".to_string()]);
    }

    #[test]
    fn all_messages_has_replies_and_other_rooms_stay_out() {
        let s = store();
        let mut reply = msg("m2", "r1", "bob", "reply", 2);
        reply.parent_id = Some("m1".into());
        s.upsert_messages(&[
            msg("m3", "r1", "bob", "later", 3),
            msg("m1", "r1", "bob", "first", 1),
            reply,
            msg("x1", "r2", "bob", "other room", 1),
        ])
        .unwrap();
        let v = s.all_messages("r1").unwrap();
        let ids: Vec<&str> = v.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["m1", "m2", "m3"]);
        assert_eq!(v[1].parent_id.as_deref(), Some("m1"));
        assert!(s.all_messages("none").unwrap().is_empty());
    }

    #[test]
    fn paging_with_before_and_limit() {
        let s = store();
        let all: Vec<Message> = (0..10)
            .map(|i| msg(&format!("m{i}"), "r1", "bob", "x", i))
            .collect();
        s.upsert_messages(&all).unwrap();
        let last3 = s.messages("r1", None, 3).unwrap();
        assert_eq!(
            last3.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["m7", "m8", "m9"]
        );
        let older = s.messages("r1", Some(last3[0].created), 3).unwrap();
        assert_eq!(
            older.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["m4", "m5", "m6"]
        );
        assert_eq!(s.latest_message_time("r1").unwrap(), Some(t(9)));
        assert_eq!(s.latest_message_time("none").unwrap(), None);
    }

    #[test]
    fn threads_and_reply_count() {
        let s = store();
        let parent = msg("p", "r1", "bob", "parent", 1);
        let mut r1 = msg("r1m", "r1", "me", "reply one", 2);
        r1.parent_id = Some("p".into());
        let mut r2 = msg("r2m", "r1", "bob", "reply two", 3);
        r2.parent_id = Some("p".into());
        s.upsert_messages(&[parent, r2, r1, msg("q", "r1", "bob", "other", 4)])
            .unwrap();

        let top = s.messages("r1", None, 10).unwrap();
        assert_eq!(
            top.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["p", "q"]
        );
        assert_eq!(top[0].reply_count, 2);
        assert_eq!(top[1].reply_count, 0);

        let thread = s.thread("p").unwrap();
        assert_eq!(
            thread.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["r1m", "r2m"]
        );
        assert_eq!(thread[0].parent_id.as_deref(), Some("p"));
        assert!(s.thread("q").unwrap().is_empty());
    }

    #[test]
    fn thread_card_fields() {
        let s = store();
        s.upsert_people(&[person("ann", "Ann"), person("cy", "Cy")])
            .unwrap();
        s.upsert_rooms(&[room("r1", "One", Some(1), None)]).unwrap();
        s.upsert_messages(&[
            msg("p", "r1", "bob", "parent text", 1),
            reply("a", "r1", "ann", "first", 2, "p"),
            reply("b", "r1", "cy", "second", 3, "p"),
            reply("c", "r1", "ann", "third **bold**", 4, "p"),
            reply("d", "r1", "me", "fourth", 5, "p"),
            reply("e", "r1", "bob", "fifth", 6, "p"),
        ])
        .unwrap();
        let p = s.message("p").unwrap().unwrap();
        assert_eq!(p.reply_count, 5);
        assert_eq!(p.last_reply_at, Some(t(6)));
        assert_eq!(p.last_reply_author.as_deref(), Some("Bob"));
        assert_eq!(p.last_reply_preview.as_deref(), Some("fifth"));
        let names: Vec<_> = p.reply_authors.iter().map(|a| a.name.as_str()).collect();
        assert_eq!(names, ["Bob", "Me Myself", "Ann"]);
        assert_eq!(
            p.reply_authors[0].avatar.as_deref(),
            Some("https://img/bob")
        );
        let r = s.thread("p").unwrap();
        assert_eq!(r[0].parent_author.as_deref(), Some("Bob"));
        assert_eq!(r[0].parent_preview.as_deref(), Some("parent text"));
        let top = s.messages("r1", None, 10).unwrap();
        assert_eq!(top.len(), 1);
        assert_eq!(top[0].last_reply_preview.as_deref(), Some("fifth"));
        let all = s.timeline("r1", None, 10, true).unwrap();
        assert_eq!(all.len(), 6);
        assert_eq!(all[0].id, "p");
        assert_eq!(all[5].parent_preview.as_deref(), Some("parent text"));
    }

    #[test]
    fn threads_query_orders_unread_first() {
        let s = store();
        s.upsert_rooms(&[
            room("r1", "One", Some(1), None),
            room("r2", "Two", Some(1), None),
        ])
        .unwrap();
        s.upsert_messages(&[
            msg("p1", "r1", "bob", "quiet thread", 1),
            msg("p2", "r1", "bob", "newer thread", 2),
            msg("p3", "r2", "bob", "unread thread", 3),
            msg("p4", "r2", "bob", "no replies", 4),
        ])
        .unwrap();
        s.init_read_markers(&["r1".to_string(), "r2".to_string()])
            .unwrap();
        let base = Utc::now() - chrono::Duration::seconds(100);
        let at = |secs: i64| base + chrono::Duration::seconds(secs);
        let mk = |id: &str, who: &str, parent: &str, secs: i64| Message {
            created: at(secs),
            ..reply(
                id,
                if parent == "p3" { "r2" } else { "r1" },
                who,
                id,
                0,
                parent,
            )
        };
        // p1 and p2 get replies before the marker time, p3 gets a reply after it.
        s.upsert_messages(&[
            mk("a1", "bob", "p1", 1),
            mk("a2", "bob", "p1", 2),
            mk("b1", "me", "p2", 5),
        ])
        .unwrap();
        let late = Message {
            created: Utc::now() + chrono::Duration::seconds(30),
            ..mk("c1", "bob", "p3", 0)
        };
        let late = Message {
            room_id: "r2".into(),
            ..late
        };
        s.upsert_messages(&[late]).unwrap();

        let threads = s.threads(10).unwrap();
        let ids: Vec<_> = threads.iter().map(|t| t.parent.id.as_str()).collect();
        assert_eq!(ids, ["p3", "p2", "p1"]);
        assert_eq!(threads[0].room_title, "Two");
        assert_eq!(threads[0].parent.thread_unread, 1);
        assert_eq!(threads[1].parent.thread_unread, 0);
        assert_eq!(
            threads[2]
                .replies
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            ["a1", "a2"]
        );
        assert_eq!(s.threads(2).unwrap().len(), 2);

        s.mark_thread_read("p3").unwrap();
        let ids: Vec<_> = s
            .threads(10)
            .unwrap()
            .into_iter()
            .map(|t| t.parent.id)
            .collect();
        assert_eq!(ids, ["p3", "p2", "p1"]);
        s.remove_room("r2").unwrap();
        assert_eq!(s.threads(10).unwrap().len(), 2);
    }

    #[test]
    fn replies_keep_only_three_in_thread_view() {
        let s = store();
        s.upsert_rooms(&[room("r1", "One", Some(1), None)]).unwrap();
        let mut all = vec![msg("p", "r1", "bob", "parent", 1)];
        for i in 0..5 {
            all.push(reply(&format!("x{i}"), "r1", "bob", "r", 2 + i, "p"));
        }
        s.upsert_messages(&all).unwrap();
        let threads = s.threads(10).unwrap();
        assert_eq!(
            threads[0]
                .replies
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            ["x2", "x3", "x4"]
        );
    }

    #[test]
    fn preview_strips_markdown_and_truncates() {
        assert_eq!(
            plain_preview("# Title\n[link](https://x.y) and `code`", false),
            "Title link and code"
        );
        assert_eq!(plain_preview("<@all> hi", false), "@all hi");
        let long = "word ".repeat(60);
        let p = plain_preview(&long, false);
        assert_eq!(p.chars().count(), 140);
        assert!(p.ends_with('…'));
    }

    #[test]
    fn attachments_round_trip() {
        let s = store();
        s.upsert_messages(&[
            msg("a", "r1", "bob", "card", 1),
            msg("b", "r1", "bob", "plain", 2),
            msg("c", "r2", "bob", "other", 3),
        ])
        .unwrap();
        let card = serde_json::json!({"contentType": "application/vnd.microsoft.card.adaptive", "content": {"type": "AdaptiveCard"}});
        s.set_attachments(&[
            ("a".into(), vec![card.clone()]),
            ("b".into(), vec![]),
            ("c".into(), vec![card.clone()]),
            ("zz".into(), vec![card.clone()]),
        ])
        .unwrap();
        let got = s.room_attachments("r1").unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].0, "a");
        assert_eq!(got[0].1[0], card);
        // An empty list clears the column.
        s.set_attachments(&[("a".into(), vec![])]).unwrap();
        assert!(s.room_attachments("r1").unwrap().is_empty());
    }

    #[test]
    fn sync_saves_attachments_and_an_update_keeps_them() {
        let s = store();
        let card = serde_json::json!({"contentType": "application/vnd.microsoft.card.adaptive", "content": {"type": "AdaptiveCard"}});
        let with = webex_api::Message {
            attachments: vec![card.clone()],
            ..msg("a", "r1", "bob", "card", 1)
        };
        s.upsert_messages(&[with]).unwrap();
        assert_eq!(s.room_attachments("r1").unwrap()[0].1[0], card);
        s.upsert_messages(&[msg("a", "r1", "bob", "card edited", 1)])
            .unwrap();
        assert_eq!(s.room_attachments("r1").unwrap().len(), 1);
    }
}
