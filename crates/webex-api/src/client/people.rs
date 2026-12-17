use super::WebexClient;
use crate::error::Result;
use crate::model::*;

impl WebexClient {
    pub async fn me(&self) -> Result<Person> {
        self.get_json(self.url(&["people", "me"])?).await
    }

    pub async fn get_person(&self, id: &str) -> Result<Person> {
        self.get_json(self.url(&["people", id])?).await
    }

    /// GET /people with `email` when the query contains an at sign, else with `displayName`.
    /// Returns the first page only, at most `max` people.
    pub async fn search_people(&self, query: &str, max: u32) -> Result<Vec<Person>> {
        if query.contains('@') {
            self.search_people_by_email(query, max).await
        } else {
            self.search_people_by_name(query, max).await
        }
    }

    /// GET /people?displayName=. The API matches names that start with the value.
    pub async fn search_people_by_name(&self, name: &str, max: u32) -> Result<Vec<Person>> {
        self.people_query("displayName", name, max).await
    }

    /// GET /people?email=. The API finds people of my organization only.
    pub async fn search_people_by_email(&self, email: &str, max: u32) -> Result<Vec<Person>> {
        self.people_query("email", email, max).await
    }

    async fn people_query(&self, key: &str, value: &str, max: u32) -> Result<Vec<Person>> {
        let mut url = self.url(&["people"])?;
        url.query_pairs_mut()
            .append_pair(key, value)
            .append_pair("max", &max.to_string());
        let list: ListResponse<Person> = self.get_json(url).await?;
        Ok(list.items)
    }

    /// Most ids that GET /people accepts in one `id` parameter.
    pub const PEOPLE_BATCH: usize = 85;
    /// GET /people?id=a,b,c. Sends one request per 85 ids. People that the API does not find are left out.
    pub async fn get_people(&self, ids: &[String]) -> Result<Vec<Person>> {
        let mut out = Vec::new();
        for chunk in ids.chunks(Self::PEOPLE_BATCH) {
            let mut url = self.url(&["people"])?;
            url.query_pairs_mut()
                .append_pair("id", &chunk.join(","))
                .append_pair("max", &chunk.len().to_string());
            let list: ListResponse<Person> = self.get_json(url).await?;
            out.extend(list.items);
        }
        Ok(out)
    }
}
