use super::WebexClient;
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    pub async fn list_teams(&self) -> Result<Vec<Team>> {
        self.list_all(self.url(&["teams"])?).await
    }
}
