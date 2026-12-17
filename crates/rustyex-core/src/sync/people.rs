//! People: cached directory entries, profiles and presence.

use super::Engine;
use crate::error::Result;
use crate::view::*;
use webex_api::{Message, Person, PersonAddress};

pub(super) fn person_view(p: &Person) -> PersonView {
    PersonView {
        id: p.id.clone(),
        display_name: p.display_name.clone(),
        email: p.emails.first().cloned(),
        avatar: p.avatar.clone(),
        status: p.status.clone(),
        title: p.title.clone(),
        department: p.department.clone(),
    }
}

/// The link of a personal room. "user@site.webex.com" gives "https://site.webex.com/meet/user".
pub(super) fn personal_room_link(sip: &str) -> Option<String> {
    let (user, site) = sip.trim().split_once('@')?;
    let site = site.trim_end_matches('/');
    if user.is_empty() || site.is_empty() || site.contains('/') || user.contains('/') {
        return None;
    }
    Some(format!("https://{site}/meet/{user}"))
}

/// The SIP address of the personal room. Prefers the primary entry of type `personal-room`.
/// The type is compared without case. Separators are ignored, so "personal_room" matches too.
/// Without a typed entry, an address on a Webex site that has a plain user name is taken.
fn personal_room_sip(p: &Person) -> Option<String> {
    let is_room = |k: &Option<String>| {
        k.as_deref()
            .is_some_and(|k| k.to_lowercase().replace(['_', ' '], "-") == "personal-room")
    };
    let valid = |v: &str| !v.trim().is_empty() && personal_room_link(v).is_some();
    p.sip_addresses
        .iter()
        .filter(|s| is_room(&s.kind) && valid(&s.value))
        .max_by_key(|s| s.primary)
        .or_else(|| {
            p.sip_addresses.iter().find(|s| {
                s.kind.is_none() && valid(&s.value) && s.value.trim().to_lowercase().ends_with(".webex.com")
            })
        })
        .map(|s| s.value.trim().to_string())
}

/// One line such as "Street 1, 70173 Stuttgart, BW, DE".
fn address_line(a: &PersonAddress) -> Option<String> {
    let clean = |o: &Option<String>| o.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
    let city = [clean(&a.postal_code), clean(&a.locality)].into_iter().flatten().collect::<Vec<_>>().join(" ");
    let parts: Vec<String> = [clean(&a.street_address), Some(city).filter(|c| !c.is_empty()), clean(&a.region), clean(&a.country)]
        .into_iter()
        .flatten()
        .collect();
    (!parts.is_empty()).then(|| parts.join(", "))
}

fn non_empty(o: Option<String>) -> Option<String> {
    o.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

pub(super) fn profile_view(p: Person) -> PersonProfile {
    let personal_room_sip = personal_room_sip(&p);
    let personal_room_link = personal_room_sip.as_deref().and_then(personal_room_link);
    let mut sip_addresses: Vec<String> = personal_room_sip.iter().cloned().collect();
    for s in &p.sip_addresses {
        let v = s.value.trim();
        if !v.is_empty() && !sip_addresses.iter().any(|x| x == v) {
            sip_addresses.push(v.to_string());
        }
    }
    let address = p.addresses.iter().find_map(address_line);
    PersonProfile {
        nickname: non_empty(p.nick_name).filter(|n| n != &p.display_name),
        sip_addresses,
        extension: non_empty(p.extension),
        manager_name: non_empty(p.manager),
        manager_id: non_empty(p.manager_id),
        address,
        timezone: non_empty(p.timezone),
        created: non_empty(p.created),
        person_type: non_empty(p.kind),
        personal_room_sip,
        personal_room_link,
        id: p.id,
        display_name: p.display_name,
        emails: p.emails,
        phone_numbers: p
            .phone_numbers
            .into_iter()
            .map(|n| PhoneView {
                kind: n.kind,
                value: n.value,
            })
            .collect(),
        title: p.title,
        department: p.department,
        status: p.status,
        last_activity: p.last_activity,
        avatar: p.avatar,
    }
}

const SEARCH_MAX: u32 = 25;

#[derive(Debug, Clone, PartialEq)]
enum RemoteQuery {
    Name(String),
    Email(String),
}

/// The People API requests for one query. The first uses the full query as a name. The second uses the
/// last word when the query has more than one word. The third uses the query as an email when it has an
/// at sign. A slot is `None` when it adds nothing.
fn remote_queries(query: &str) -> [Option<RemoteQuery>; 3] {
    let full = RemoteQuery::Name(query.to_string());
    let last = query
        .split_whitespace()
        .last()
        .filter(|w| *w != query && w.chars().count() >= 2);
    [
        Some(full),
        last.map(|w| RemoteQuery::Name(w.to_string())),
        query
            .contains('@')
            .then(|| RemoteQuery::Email(query.to_string())),
    ]
}

/// 0 exact email, 1 name starts with the query, 2 every word starts a word of name or email, 3 other.
fn match_rank(query: &str, p: &PersonView) -> u8 {
    let q = query.to_lowercase();
    let name = p.display_name.to_lowercase();
    let email = p.email.as_deref().unwrap_or("").to_lowercase();
    if !email.is_empty() && email == q {
        return 0;
    }
    if name.starts_with(&q) {
        return 1;
    }
    let starts_word = |text: &str, w: &str| {
        text.split(|c: char| !c.is_alphanumeric())
            .any(|t| t.starts_with(w))
    };
    if q.split_whitespace()
        .all(|w| starts_word(&name, w) || starts_word(&email, w))
    {
        return 2;
    }
    3
}

/// Merges cached and remote people by id. The remote entry wins because it carries presence.
fn merge_and_rank(query: &str, local: Vec<PersonView>, remote: &[Person]) -> Vec<PersonView> {
    let mut all: Vec<PersonView> = Vec::new();
    for v in local.into_iter().chain(remote.iter().map(person_view)) {
        match all.iter_mut().find(|x| x.id == v.id) {
            Some(x) => {
                let (title, department) = (x.title.clone(), x.department.clone());
                *x = v;
                x.title = x.title.take().or(title);
                x.department = x.department.take().or(department);
            }
            None => all.push(v),
        }
    }
    all.sort_by_cached_key(|p| (match_rank(query, p), p.display_name.to_lowercase()));
    all.truncate(SEARCH_MAX as usize);
    all
}

impl Engine {
    /// Fetches the people that the store does not know yet. Failures are logged and skipped.
    pub(super) async fn fetch_unknown_people(&self, messages: &[Message]) -> Result<()> {
        let ids: Vec<String> = messages.iter().map(|m| m.person_id.clone()).collect();
        self.fetch_people_by_id(&ids).await
    }

    /// Loads the other member of each direct room whose person is not cached yet.
    /// The room list uses that person for the avatar.
    pub(super) async fn fetch_direct_room_people(&self, rooms: &[webex_api::Room]) -> Result<()> {
        let me = self.store.me()?.map(|m| m.id).unwrap_or_default();
        let mut ids = Vec::new();
        for room in rooms
            .iter()
            .filter(|r| r.room_type == webex_api::RoomType::Direct)
        {
            if self.store.has_person_named(&room.title)? {
                continue;
            }
            match self.client.list_memberships(&room.id).await {
                Ok(members) => ids.extend(
                    members
                        .into_iter()
                        .map(|m| m.person_id)
                        .filter(|id| *id != me),
                ),
                Err(e) => tracing::warn!("could not list members of room {}: {e}", room.id),
            }
        }
        self.fetch_people_by_id(&ids).await
    }

    pub(super) async fn fetch_people_by_id(&self, ids: &[String]) -> Result<()> {
        let missing = self.store.missing_people(ids)?;
        let mut people = Vec::new();
        for id in missing {
            match self.client.get_person(&id).await {
                Ok(p) => people.push(p),
                Err(e) => tracing::warn!("could not fetch person {id}: {e}"),
            }
        }
        if !people.is_empty() {
            self.store.upsert_people(&people)?;
        }
        Ok(())
    }

    /// Searches the directory. Cached people match at once. Queries of 2 or more characters also ask the
    /// People API with up to three parallel requests. Results merge by id and rank by match quality.
    /// A failed request is skipped when other requests or the cache give results.
    pub async fn search_people(&self, query: &str) -> Result<Vec<PersonView>> {
        let query = query.trim();
        let local = self.store.search_people_local(query, SEARCH_MAX as usize)?;
        if query.chars().count() < 2 {
            return Ok(local);
        }
        let [a, b, c] = remote_queries(query);
        let (ra, rb, rc) = tokio::join!(
            self.remote_people(a),
            self.remote_people(b),
            self.remote_people(c)
        );
        let mut remote = Vec::new();
        let mut first_error = None;
        for res in [ra, rb, rc].into_iter().flatten() {
            match res {
                Ok(people) => remote.extend(people),
                Err(e) => {
                    tracing::warn!("people search request failed: {e}");
                    first_error.get_or_insert(e);
                }
            }
        }
        if let Some(e) = first_error
            && remote.is_empty()
            && local.is_empty()
        {
            return Err(e.into());
        }
        if !remote.is_empty() {
            self.store.upsert_people(&remote)?;
        }
        Ok(merge_and_rank(query, local, &remote))
    }

    async fn remote_people(
        &self,
        q: Option<RemoteQuery>,
    ) -> Option<std::result::Result<Vec<Person>, webex_api::Error>> {
        Some(match q? {
            RemoteQuery::Name(n) => self.client.search_people_by_name(&n, SEARCH_MAX).await,
            RemoteQuery::Email(e) => self.client.search_people_by_email(&e, SEARCH_MAX).await,
        })
    }

    /// Profile of one person.
    pub async fn person_profile(&self, id: &str) -> Result<PersonProfile> {
        let person = self.client.get_person(id).await?;
        self.store.upsert_people(std::slice::from_ref(&person))?;
        Ok(profile_view(person))
    }

    /// Presence of many people in one batched call. Also refreshes the cached names and pictures.
    pub async fn people_status(&self, ids: &[String]) -> Result<Vec<PersonStatus>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let people = self.client.get_people(ids).await?;
        self.store.upsert_people(&people)?;
        Ok(people
            .into_iter()
            .map(|p| PersonStatus {
                id: p.id,
                status: p.status,
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use std::sync::Arc;
    use webex_api::WebexClient;
    use wiremock::matchers::{method, path, query_param};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn items(body: &str) -> ResponseTemplate {
        ResponseTemplate::new(200)
            .set_body_raw(format!(r#"{{"items":[{body}]}}"#), "application/json")
    }

    async fn setup() -> (MockServer, Engine) {
        let server = MockServer::start().await;
        let store = Arc::new(Store::open_in_memory().unwrap());
        let engine = Engine::new(WebexClient::with_base_url("tok", server.uri()), store);
        (server, engine)
    }

    const ANNA: &str = r#"{"id":"a","displayName":"Anna Schmidt","emails":["anna@example.com"],"title":"Engineer","department":"R&D","status":"active"}"#;
    const ANNE: &str = r#"{"id":"b","displayName":"Anne Schmidtke","emails":["anne@example.com"]}"#;

    #[test]
    fn remote_queries_follow_the_spec() {
        use RemoteQuery::*;
        assert_eq!(
            remote_queries("anna"),
            [Some(Name("anna".into())), None, None]
        );
        assert_eq!(
            remote_queries("anna schmidt"),
            [
                Some(Name("anna schmidt".into())),
                Some(Name("schmidt".into())),
                None
            ]
        );
        let q = remote_queries("anna@example.com");
        assert_eq!(q[2], Some(Email("anna@example.com".into())));
    }

    #[tokio::test]
    async fn two_word_query_sends_both_requests_and_merges_by_id() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/people"))
            .and(query_param("displayName", "anna schmidt"))
            .respond_with(items(ANNA))
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/people"))
            .and(query_param("displayName", "schmidt"))
            .respond_with(items(&format!("{ANNA},{ANNE}")))
            .expect(1)
            .mount(&server)
            .await;
        let found = engine.search_people("anna schmidt").await.unwrap();
        let ids: Vec<_> = found.iter().map(|p| p.id.as_str()).collect();
        assert_eq!(ids, ["a", "b"]);
        assert_eq!(found[0].title.as_deref(), Some("Engineer"));
        assert_eq!(found[0].department.as_deref(), Some("R&D"));
        assert_eq!(found[0].status.as_deref(), Some("active"));
        // The next search finds them in the cache without the network.
        assert_eq!(
            engine.store.search_people_local("anne", 5).unwrap().len(),
            1
        );
    }

    #[tokio::test]
    async fn short_query_uses_only_the_cache() {
        let (_server, engine) = setup().await;
        let p: Person = serde_json::from_str(ANNA).unwrap();
        engine.store.upsert_people(&[p]).unwrap();
        assert_eq!(engine.search_people("a").await.unwrap().len(), 1);
        assert!(engine.search_people("").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn email_query_asks_by_email_and_ranks_exact_first() {
        let (server, engine) = setup().await;
        Mock::given(method("GET"))
            .and(path("/people"))
            .and(query_param("displayName", "anna@example.com"))
            .respond_with(items(""))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/people"))
            .and(query_param("email", "anna@example.com"))
            .respond_with(items(&format!("{ANNE},{ANNA}")))
            .expect(1)
            .mount(&server)
            .await;
        let found = engine.search_people("anna@example.com").await.unwrap();
        assert_eq!(found[0].id, "a");
    }

    #[tokio::test]
    async fn failed_request_gives_cached_results() {
        let (server, engine) = setup().await;
        let p: Person = serde_json::from_str(ANNA).unwrap();
        engine.store.upsert_people(&[p]).unwrap();
        Mock::given(method("GET"))
            .and(path("/people"))
            .respond_with(ResponseTemplate::new(429).insert_header("retry-after", "1"))
            .mount(&server)
            .await;
        assert_eq!(engine.search_people("anna").await.unwrap().len(), 1);
        assert!(engine.search_people("nobody").await.is_err());
    }

    #[test]
    fn personal_room_link_from_sip() {
        assert_eq!(
            personal_room_link("alex.morgan@example.webex.com").as_deref(),
            Some("https://example.webex.com/meet/alex.morgan")
        );
        assert_eq!(personal_room_link("nobody"), None);
        assert_eq!(personal_room_link("@example.webex.com"), None);
    }

    #[test]
    fn profile_view_takes_personal_room() {
        let p: Person = serde_json::from_str(
            r#"{"id":"1","displayName":"A","sipAddresses":[
                {"type":"enterprise","value":"a@corp.example.com","primary":true},
                {"type":"personal-room","value":"a.b@site.webex.com","primary":false}]}"#,
        )
        .unwrap();
        let v = profile_view(p);
        assert_eq!(v.personal_room_sip.as_deref(), Some("a.b@site.webex.com"));
        assert_eq!(v.personal_room_link.as_deref(), Some("https://site.webex.com/meet/a.b"));
        let none = profile_view(Person::default());
        assert_eq!(none.personal_room_sip, None);
        assert_eq!(none.personal_room_link, None);
    }

    #[test]
    fn profile_view_takes_more_fields() {
        let p: Person = serde_json::from_str(
            r#"{"id":"1","displayName":"A B","nickName":"Abby","extension":"1234","manager":"M","managerId":"m1",
                "timezone":"Europe/Berlin","created":"2020-01-02T03:04:05.000Z","type":"bot",
                "addresses":[{"type":"work","streetAddress":"Main St 1","postalCode":"70173","locality":"Stuttgart","country":"DE"}],
                "sipAddresses":[{"type":"Personal_Room","value":"a.b@site.webex.com","primary":null},
                                {"type":"enterprise","value":"a@corp.example.com","primary":true}]}"#,
        )
        .unwrap();
        let v = profile_view(p);
        assert_eq!(v.personal_room_sip.as_deref(), Some("a.b@site.webex.com"));
        assert_eq!(v.sip_addresses, vec!["a.b@site.webex.com", "a@corp.example.com"]);
        assert_eq!(v.nickname.as_deref(), Some("Abby"));
        assert_eq!(v.extension.as_deref(), Some("1234"));
        assert_eq!(v.manager_name.as_deref(), Some("M"));
        assert_eq!(v.manager_id.as_deref(), Some("m1"));
        assert_eq!(v.timezone.as_deref(), Some("Europe/Berlin"));
        assert_eq!(v.person_type.as_deref(), Some("bot"));
        assert_eq!(v.address.as_deref(), Some("Main St 1, 70173 Stuttgart, DE"));
    }
}
