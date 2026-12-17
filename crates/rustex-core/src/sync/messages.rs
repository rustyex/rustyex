//! Messages: paging, sending, editing and thread read state.

use super::{CoreEvent, Engine, PAGE_SIZE};
use crate::error::Result;
use crate::view::*;
use chrono::{DateTime, Utc};
use webex_api::{Attachment, Message, MessageQuery, NewMessage};

impl Engine {
    /// Fetches the newest page of a room and stores it. Returns the stored messages.
    pub(super) async fn fetch_room_page(
        &self,
        room_id: &str,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<Message>> {
        let query = MessageQuery {
            room_id: room_id.to_string(),
            before,
            max: Some(PAGE_SIZE),
            ..MessageQuery::default()
        };
        let messages = self.client.list_messages(&query).await?;
        self.fetch_unknown_people(&messages).await?;
        self.store.upsert_messages(&messages)?;
        Ok(messages)
    }

    /// Fetches older messages of a room from the API into the store and returns them.
    /// With `with_replies` the list also has thread replies.
    pub async fn load_older(
        &self,
        room_id: &str,
        before: Option<DateTime<Utc>>,
        with_replies: bool,
    ) -> Result<Vec<MessageView>> {
        let fetched = self.fetch_room_page(room_id, before).await?;
        let mut views = Vec::new();
        for m in &fetched {
            if (with_replies || m.parent_id.is_none())
                && let Some(v) = self.store.message(&m.id)?
            {
                views.push(v);
            }
        }
        views.sort_by(|a, b| a.created.cmp(&b.created).then_with(|| a.id.cmp(&b.id)));
        Ok(views)
    }

    /// Emits `MessageUpdated` for the parent of a reply, so its thread card changes at once.
    pub(super) fn emit_parent_update(&self, parent_id: Option<&str>) -> Result<()> {
        if let Some(id) = parent_id
            && let Some(parent) = self.store.message(id)?
        {
            self.emit(CoreEvent::MessageUpdated { message: parent });
        }
        Ok(())
    }

    /// Marks a thread as read and updates the card and the room unread counts.
    pub fn mark_thread_read(&self, parent_id: &str) -> Result<()> {
        self.store.mark_thread_read(parent_id)?;
        self.emit_parent_update(Some(parent_id))?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Stores a message that the API accepted and returns its view.
    pub(super) async fn store_sent(&self, sent: Message) -> Result<MessageView> {
        self.fetch_unknown_people(std::slice::from_ref(&sent))
            .await?;
        self.store.upsert_messages(std::slice::from_ref(&sent))?;
        self.store.touch_room(&sent.room_id, sent.created)?;
        let view = self.store.message(&sent.id)?.ok_or_else(|| {
            crate::Error::Io(std::io::Error::other("sent message missing from store"))
        })?;
        self.emit_parent_update(sent.parent_id.as_deref())?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(view)
    }

    pub async fn send(
        &self,
        room_id: &str,
        parent_id: Option<&str>,
        markdown: &str,
    ) -> Result<MessageView> {
        let new = NewMessage {
            room_id: Some(room_id.to_string()),
            parent_id: parent_id.map(str::to_string),
            markdown: Some(markdown.to_string()),
            ..NewMessage::default()
        };
        let sent = self.client.send_message(&new).await?;
        self.store_sent(sent).await
    }

    /// Sends one message with one file. `markdown` can be empty.
    pub async fn send_file(
        &self,
        room_id: &str,
        parent_id: Option<&str>,
        markdown: &str,
        file: Attachment,
    ) -> Result<MessageView> {
        let new = NewMessage {
            room_id: Some(room_id.to_string()),
            parent_id: parent_id.map(str::to_string),
            markdown: (!markdown.trim().is_empty()).then(|| markdown.to_string()),
            ..NewMessage::default()
        };
        let sent = self.client.send_message_with_file(&new, file).await?;
        self.store_sent(sent).await
    }

    /// Edits a message through the API, updates the store and emits `MessageUpdated`.
    pub async fn edit_message(
        &self,
        message_id: &str,
        room_id: &str,
        markdown: &str,
    ) -> Result<MessageView> {
        let mut edited = self
            .client
            .edit_message(message_id, room_id, markdown)
            .await?;
        // The edit response should carry `updated`. Make sure the UI shows the message as edited.
        edited.updated.get_or_insert_with(Utc::now);
        if edited.markdown.is_none() {
            edited.markdown = Some(markdown.to_string());
        }
        self.store.upsert_messages(std::slice::from_ref(&edited))?;
        let view = self.store.message(message_id)?.ok_or_else(|| {
            crate::Error::Io(std::io::Error::other("edited message missing from store"))
        })?;
        self.emit(CoreEvent::MessageUpdated {
            message: view.clone(),
        });
        self.emit_parent_update(view.parent_id.as_deref())?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(view)
    }

    /// Deletes a message through the API, removes it from the store and emits `MessageRemoved`.
    pub async fn delete_message(&self, message_id: &str) -> Result<()> {
        let existing = self.store.message(message_id)?;
        let room_id = existing
            .as_ref()
            .map(|m| m.room_id.clone())
            .unwrap_or_default();
        let parent_id = existing.and_then(|m| m.parent_id);
        self.client.delete_message(message_id).await?;
        self.store.delete_message(message_id)?;
        self.emit(CoreEvent::MessageRemoved {
            message_id: message_id.to_string(),
            room_id,
        });
        self.emit_parent_update(parent_id.as_deref())?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }
}
