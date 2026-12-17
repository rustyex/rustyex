//! Adaptive card commands. T2.6 owns this file.

use super::{CmdResult, engine, err};
use crate::state::AppState;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use tauri::State;
use webex_api::model::ADAPTIVE_CARD_TYPE;

/// One adaptive card of a message. `card` is the raw card JSON.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CardView {
    pub message_id: String,
    pub card: Value,
}

/// Keeps the adaptive cards of the attachments. Each message gets its first card.
fn cards_of(items: Vec<(String, Vec<Value>)>) -> Vec<CardView> {
    items
        .into_iter()
        .filter_map(|(message_id, list)| {
            let card = list.into_iter().find_map(|a| {
                let is_card =
                    a.get("contentType").and_then(Value::as_str) == Some(ADAPTIVE_CARD_TYPE);
                if is_card {
                    a.get("content").cloned().filter(Value::is_object)
                } else {
                    None
                }
            })?;
            Some(CardView { message_id, card })
        })
        .collect()
}

/// Cards of the newest messages of a room. `before` is an RFC 3339 time stamp for older messages.
/// The command asks Webex and saves the answer. When Webex fails, it serves the cached cards.
#[tauri::command]
pub async fn message_cards(
    state: State<'_, AppState>,
    room_id: String,
    before: Option<String>,
) -> CmdResult<Vec<CardView>> {
    let engine = engine(&state).await?;
    let before = before
        .map(|s| DateTime::parse_from_rfc3339(&s).map(|t| t.with_timezone(&Utc)))
        .transpose()
        .map_err(err)?;
    match engine
        .client
        .list_message_attachments(&room_id, before, 50)
        .await
    {
        Ok(items) => {
            let pairs: Vec<(String, Vec<Value>)> =
                items.into_iter().map(|m| (m.id, m.attachments)).collect();
            // A failed cache write does not hide the cards.
            let _ = engine.store.set_attachments(&pairs);
            Ok(cards_of(pairs))
        }
        Err(e) => {
            let cached = engine.store.room_attachments(&room_id).map_err(err)?;
            if cached.is_empty() {
                Err(err(e))
            } else {
                Ok(cards_of(cached))
            }
        }
    }
}

/// Sends the inputs of a card submit with POST /attachment/actions.
#[tauri::command]
pub async fn submit_card(
    state: State<'_, AppState>,
    message_id: String,
    inputs: Value,
) -> CmdResult<()> {
    let engine = engine(&state).await?;
    engine
        .client
        .submit_attachment_action(&message_id, &inputs)
        .await
        .map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keeps_only_adaptive_cards() {
        let card = json!({"contentType": ADAPTIVE_CARD_TYPE, "content": {"type": "AdaptiveCard"}});
        let other = json!({"contentType": "text/plain", "content": {"x": 1}});
        let out = cards_of(vec![
            ("a".into(), vec![other.clone(), card]),
            ("b".into(), vec![other]),
        ]);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].message_id, "a");
        assert_eq!(out[0].card["type"], "AdaptiveCard");
    }
}
