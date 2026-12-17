//! Conversion of Mercury UUIDs to REST ids.
//!
//! Mercury activities carry plain UUIDs. The REST API expects
//! `base64("ciscospark://<cluster>/<TYPE>/<uuid>")`. The format was checked in the
//! source of the crate `webex` 0.10 (`GlobalId::new_with_cluster_unchecked`). That code uses
//! standard base64 with padding, the cluster `us` by default, and the type names
//! `MESSAGE` and `ROOM`.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use uuid::Uuid;

/// Resource types that this crate can convert.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResourceKind {
    Message,
    Room,
    Person,
}

impl ResourceKind {
    fn as_str(self) -> &'static str {
        match self {
            ResourceKind::Message => "MESSAGE",
            ResourceKind::Room => "ROOM",
            ResourceKind::Person => "PEOPLE",
        }
    }
}

/// Converts a UUID to a REST id with the cluster `us`.
/// A value that is not a UUID is returned unchanged. It is assumed to be a REST id already.
pub fn uuid_to_rest_id(kind: ResourceKind, id: &str) -> String {
    uuid_to_rest_id_with_cluster(kind, id, "us")
}

/// Same as [`uuid_to_rest_id`] with an explicit cluster.
// TODO: Mercury does not tell the cluster. Only `us` is verified.
pub fn uuid_to_rest_id_with_cluster(kind: ResourceKind, id: &str, cluster: &str) -> String {
    if Uuid::parse_str(id).is_ok() {
        STANDARD.encode(format!("ciscospark://{cluster}/{}/{id}", kind.as_str()))
    } else {
        id.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_uuid_to_message_id() {
        let uuid = "0b3a8a50-0000-4000-8000-0123456789ab";
        let id = uuid_to_rest_id(ResourceKind::Message, uuid);
        let decoded = STANDARD.decode(&id).unwrap();
        assert_eq!(
            decoded,
            format!("ciscospark://us/MESSAGE/{uuid}").into_bytes()
        );
    }

    #[test]
    fn converts_uuid_to_room_id() {
        let uuid = "0b3a8a50-0000-4000-8000-0123456789ab";
        let id = uuid_to_rest_id(ResourceKind::Room, uuid);
        let decoded = STANDARD.decode(&id).unwrap();
        assert_eq!(decoded, format!("ciscospark://us/ROOM/{uuid}").into_bytes());
    }

    #[test]
    fn keeps_rest_ids() {
        let id = "Y2lzY29zcGFyazovL3VzL1JPT00vYWJj";
        assert_eq!(uuid_to_rest_id(ResourceKind::Room, id), id);
    }
}
