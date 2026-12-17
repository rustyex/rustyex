//! Reminders for saved messages (S10). Reminders stay local. Webex has no known API for them.
//!
//! The UI asks for due reminders about every 30 seconds through the command fire_due_reminders.
//! The clock is a parameter, so tests can use a fake clock.

use super::Engine;
use crate::error::Result;
use crate::store::SavedView;
use chrono::Utc;

/// A reminder that fires later than this after its time counts as missed.
/// The app was closed or the computer slept at the due time.
pub const MISSED_AFTER_MS: i64 = 2 * 60 * 1000;

impl Engine {
    /// Fires the reminders that are due at now_ms. Each reminder fires once.
    pub fn fire_due_reminders_at(&self, now_ms: i64) -> Result<Vec<SavedView>> {
        self.store.fire_due_reminders(now_ms, MISSED_AFTER_MS)
    }

    /// Fires the reminders that are due now.
    pub fn fire_due_reminders(&self) -> Result<Vec<SavedView>> {
        self.fire_due_reminders_at(Utc::now().timestamp_millis())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use std::sync::Arc;
    use webex_api::WebexClient;

    #[test]
    fn scheduler_marks_late_reminders_as_missed() {
        let store = Arc::new(Store::open_in_memory().unwrap());
        let engine = Engine::new(
            WebexClient::with_base_url("tok", "http://localhost:1"),
            store,
        );
        engine
            .store
            .save_message("m1", "reminder", Some(10_000), Some("r1"))
            .unwrap();
        engine
            .store
            .save_message("m2", "reminder", Some(20_000), Some("r1"))
            .unwrap();
        assert!(engine.fire_due_reminders_at(9_000).unwrap().is_empty());
        let on_time = engine.fire_due_reminders_at(15_000).unwrap();
        assert_eq!(on_time.len(), 1);
        assert!(!on_time[0].missed);
        let late = engine
            .fire_due_reminders_at(20_000 + MISSED_AFTER_MS + 1)
            .unwrap();
        assert_eq!(late.len(), 1);
        assert!(late[0].missed);
        assert!(engine.fire_due_reminders_at(1_000_000).unwrap().is_empty());
    }
}
