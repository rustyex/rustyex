//! Rooms: sync of the room list, spaces and members.

use super::{ACTIVE_ROOMS, CoreEvent, Engine};
use crate::error::Result;
use crate::view::*;
use webex_api::NewMessage;

impl Engine {
    /// Initial sync: me, teams, rooms, and the newest page of messages of the 30 most active rooms.
    pub async fn initial_sync(&self) -> Result<()> {
        let me = self.client.me().await?;
        self.store.set_me(&me)?;
        let teams = self.client.list_teams().await?;
        self.store.upsert_teams(&teams)?;
        let mut rooms = self.client.list_rooms().await?;
        self.store.upsert_rooms(&rooms)?;
        // Webex has no documented read state. Rooms without a local marker start as read.
        // TODO: use server side read state if Webex documents one.
        let ids: Vec<String> = rooms.iter().map(|r| r.id.clone()).collect();
        self.store.init_read_markers(&ids)?;
        // Show the room list before the slower message fetch.
        self.emit(CoreEvent::RoomsChanged);
        rooms.sort_by_key(|r| std::cmp::Reverse(r.last_activity));
        for room in rooms.iter().take(ACTIVE_ROOMS) {
            // One failing room must not stop the whole sync.
            if let Err(e) = self.fetch_room_page(&room.id, None).await {
                tracing::warn!("could not sync room {}: {e}", room.id);
            }
        }
        self.fetch_direct_room_people(&rooms).await?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Syncs rooms and the messages that arrived while the connection was down.
    pub(super) async fn incremental_sync(&self) -> Result<()> {
        let mut rooms = self.client.list_rooms().await?;
        self.store.upsert_rooms(&rooms)?;
        rooms.sort_by_key(|r| std::cmp::Reverse(r.last_activity));
        for room in rooms.iter().take(ACTIVE_ROOMS) {
            let latest = self.store.latest_message_time(&room.id)?;
            let stale = match (latest, room.last_activity) {
                (None, _) => true,
                (Some(l), Some(a)) => a > l,
                (Some(_), None) => false,
            };
            if !stale {
                continue;
            }
            match self.fetch_room_page(&room.id, None).await {
                Ok(messages) => {
                    for m in messages
                        .iter()
                        .filter(|m| latest.is_none_or(|l| m.created > l))
                    {
                        if let Some(view) = self.store.message(&m.id)? {
                            self.emit(CoreEvent::MessageAdded { message: view });
                        }
                        self.emit_parent_update(m.parent_id.as_deref())?;
                    }
                }
                Err(e) => tracing::warn!("could not sync room {}: {e}", room.id),
            }
        }
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    pub(super) fn room_view(&self, room_id: &str) -> Result<RoomView> {
        self.store
            .rooms()?
            .into_iter()
            .find(|r| r.id == room_id)
            .ok_or_else(|| crate::Error::Io(std::io::Error::other("room missing from store")))
    }

    pub(super) async fn member_view(&self, m: webex_api::Membership) -> Result<MemberView> {
        self.fetch_people_by_id(std::slice::from_ref(&m.person_id))
            .await?;
        let person = self.store.person(&m.person_id)?;
        let display_name = m
            .person_display_name
            .clone()
            .or_else(|| person.as_ref().map(|p| p.display_name.clone()))
            .or_else(|| m.person_email.clone())
            .unwrap_or_else(|| m.person_id.clone());
        Ok(MemberView {
            membership_id: m.id,
            email: m
                .person_email
                .or_else(|| person.as_ref().and_then(|p| p.email.clone())),
            avatar: person.and_then(|p| p.avatar),
            person_id: m.person_id,
            display_name,
            is_moderator: m.is_moderator,
            status: None,
        })
    }

    pub async fn members(&self, room_id: &str) -> Result<Vec<MemberView>> {
        let memberships = self.client.list_memberships(room_id).await?;
        self.remember_my_membership(room_id, &memberships)?;
        let ids: Vec<String> = memberships.iter().map(|m| m.person_id.clone()).collect();
        // One batched call gives the presence of the first 300 people and fills the cache.
        let mut status = std::collections::HashMap::new();
        match self.client.get_people(&ids[..ids.len().min(300)]).await {
            Ok(people) => {
                self.store.upsert_people(&people)?;
                status.extend(
                    people
                        .into_iter()
                        .filter_map(|p| p.status.map(|s| (p.id, s))),
                );
            }
            Err(e) => tracing::warn!("could not load people of room {room_id}: {e}"),
        }
        self.fetch_people_by_id(&ids).await?;
        let mut out = Vec::new();
        for m in memberships {
            let mut view = self.member_view(m).await?;
            view.status = status.get(&view.person_id).cloned();
            out.push(view);
        }
        out.sort_by_key(|m| m.display_name.to_lowercase());
        Ok(out)
    }

    /// Stores my membership id and moderator flag from a list of memberships of one room.
    fn remember_my_membership(
        &self,
        room_id: &str,
        memberships: &[webex_api::Membership],
    ) -> Result<()> {
        if let Some(me) = self.store.me()?
            && let Some(mine) = memberships.iter().find(|m| m.person_id == me.id)
        {
            self.store
                .set_my_membership(room_id, &mine.id, mine.is_moderator)?;
        }
        Ok(())
    }

    /// My membership id in a room. Reads the cache first and asks Webex when it is empty.
    async fn my_membership_id(&self, room_id: &str) -> Result<String> {
        if let Some(id) = self.store.my_membership_id(room_id)? {
            return Ok(id);
        }
        let me = self.store.me()?.ok_or(crate::Error::NotLoggedIn)?;
        let list = self.client.find_membership(room_id, &me.id).await?;
        self.remember_my_membership(room_id, &list)?;
        list.into_iter()
            .next()
            .map(|m| m.id)
            .ok_or_else(|| crate::Error::Message("You are not a member of this space".into()))
    }

    /// Hides or shows a direct space. The hidden flag lives in my membership.
    pub async fn hide_direct(&self, room_id: &str, hidden: bool) -> Result<()> {
        let id = self.my_membership_id(room_id).await?;
        self.client
            .update_membership(&id, None, Some(hidden))
            .await?;
        self.store.set_room_hidden(room_id, hidden)?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Gives or takes the moderator role of one membership.
    pub async fn set_moderator(&self, membership_id: &str, moderator: bool) -> Result<MemberView> {
        let m = self
            .client
            .update_membership(membership_id, Some(moderator), None)
            .await?;
        if self.store.me()?.is_some_and(|me| me.id == m.person_id) {
            self.store
                .set_my_membership(&m.room_id, &m.id, m.is_moderator)?;
        }
        self.emit(CoreEvent::RoomsChanged);
        self.member_view(m).await
    }

    /// Locks or unlocks a space for moderators.
    pub async fn set_locked(&self, room_id: &str, locked: bool) -> Result<()> {
        let title = self.room_view(room_id)?.title;
        let room = self.client.set_room_locked(room_id, &title, locked).await?;
        self.store.upsert_rooms(&[room])?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Turns announcement mode of a space on or off. Only the live details show it.
    pub async fn set_announcement_only(&self, room_id: &str, on: bool) -> Result<()> {
        let title = self.room_view(room_id)?.title;
        let room = self
            .client
            .set_room_announcement_only(room_id, &title, on)
            .await?;
        self.store.upsert_rooms(&[room])?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Creates a space and adds the people. A failed invite does not undo the space.
    pub async fn create_space(&self, title: &str, emails: &[String]) -> Result<RoomView> {
        let room = self.client.create_room(title).await?;
        self.store.upsert_rooms(std::slice::from_ref(&room))?;
        let mut failed = Vec::new();
        for email in emails {
            if let Err(e) = self.client.add_membership(&room.id, email).await {
                tracing::warn!("could not add {email} to new space: {e}");
                failed.push(email.clone());
            }
        }
        self.emit(CoreEvent::RoomsChanged);
        if !failed.is_empty() {
            return Err(crate::Error::Message(format!(
                "The space was created, but these people could not be added: {}",
                failed.join(", ")
            )));
        }
        self.room_view(&room.id)
    }

    pub async fn rename_space(&self, room_id: &str, title: &str) -> Result<()> {
        let room = self.client.update_room(room_id, title, None).await?;
        self.store.upsert_rooms(&[room])?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Sets name and description of a space.
    pub async fn update_space(&self, room_id: &str, title: &str, description: &str) -> Result<()> {
        let room = self
            .client
            .update_room(room_id, title, Some(description))
            .await?;
        self.store.upsert_rooms(&[room])?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Deletes a space for everybody and removes it from the cache.
    pub async fn delete_space(&self, room_id: &str) -> Result<()> {
        self.client.delete_room(room_id).await?;
        self.store.remove_room(room_id)?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Live details of a space, with meeting info and my role.
    pub async fn space_details(&self, room_id: &str) -> Result<SpaceDetails> {
        let me = self.store.me()?.ok_or(crate::Error::NotLoggedIn)?;
        let room = self.client.get_room(room_id).await?;
        self.store.upsert_rooms(std::slice::from_ref(&room))?;
        let direct = room.room_type == webex_api::RoomType::Direct;
        let info = match self.client.room_meeting_info(room_id).await {
            Ok(i) => Some(i),
            Err(e) => {
                tracing::info!("no meeting info for room {room_id}: {e}");
                None
            }
        };
        let is_moderator = match self.client.find_membership(room_id, &me.id).await {
            Ok(list) => {
                self.remember_my_membership(room_id, &list)?;
                list.iter().any(|m| m.is_moderator)
            }
            Err(e) => {
                tracing::warn!("could not read my membership of room {room_id}: {e}");
                false
            }
        };
        let mut creator_name = None;
        if let Some(id) = &room.creator_id {
            self.fetch_people_by_id(std::slice::from_ref(id)).await?;
            creator_name = self.store.person(id)?.map(|p| p.display_name);
        }
        let team_name = self
            .store
            .rooms()?
            .into_iter()
            .find(|r| r.id == room_id)
            .and_then(|r| r.team_name);
        let can_delete =
            !direct && (is_moderator || room.creator_id.as_deref() == Some(me.id.as_str()));
        Ok(SpaceDetails {
            id: room.id,
            title: room.title,
            description: room.description,
            is_direct: direct,
            is_locked: room.is_locked,
            is_announcement_only: room.is_announcement_only,
            created: room.created,
            creator_id: room.creator_id,
            creator_name,
            team_id: room.team_id,
            team_name,
            meeting_link: info.as_ref().and_then(|i| i.meeting_link.clone()),
            sip_address: info.as_ref().and_then(|i| i.sip_address.clone()),
            meeting_number: info.and_then(|i| i.meeting_number),
            is_moderator,
            can_delete,
        })
    }

    pub async fn add_member(&self, room_id: &str, email: &str) -> Result<MemberView> {
        let membership = self.client.add_membership(room_id, email).await?;
        self.member_view(membership).await
    }

    pub async fn remove_member(&self, membership_id: &str) -> Result<()> {
        Ok(self.client.delete_membership(membership_id).await?)
    }

    /// Finds my membership in the room, deletes it and removes the room from the store.
    pub async fn leave_space(&self, room_id: &str) -> Result<()> {
        let me = self.store.me()?.ok_or(crate::Error::NotLoggedIn)?;
        let memberships = self.client.list_memberships(room_id).await?;
        let mine = memberships
            .into_iter()
            .find(|m| m.person_id == me.id)
            .ok_or_else(|| crate::Error::Message("You are not a member of this space".into()))?;
        self.client.delete_membership(&mine.id).await?;
        self.store.remove_room(room_id)?;
        self.emit(CoreEvent::RoomsChanged);
        Ok(())
    }

    /// Sends the first message to a person by email and returns the direct room.
    pub async fn start_direct(&self, email: &str, markdown: &str) -> Result<RoomView> {
        let new = NewMessage {
            to_person_email: Some(email.to_string()),
            markdown: Some(markdown.to_string()),
            ..NewMessage::default()
        };
        let sent = self.client.send_message(&new).await?;
        let room = self.client.get_room(&sent.room_id).await?;
        self.store.upsert_rooms(std::slice::from_ref(&room))?;
        self.fetch_direct_room_people(std::slice::from_ref(&room))
            .await?;
        self.store_sent(sent).await?;
        self.room_view(&room.id)
    }
}
