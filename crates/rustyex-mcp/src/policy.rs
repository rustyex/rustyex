//! The tool catalog and the mode of each tool.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// What happens when an agent calls a tool.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ToolMode {
    /// The user approves each call in the app.
    Ask,
    /// The call runs at once.
    Allow,
    /// The tool is hidden and refuses calls.
    Off,
}

impl ToolMode {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "ask" => Some(Self::Ask),
            "allow" => Some(Self::Allow),
            "off" => Some(Self::Off),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ask => "ask",
            Self::Allow => "allow",
            Self::Off => "off",
        }
    }
}

/// One tool of the server.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub name: &'static str,
    pub description: &'static str,
    /// The tool changes something in Webex.
    pub write: bool,
}

impl ToolSpec {
    /// Write tools ask every time. Read tools run at once.
    pub fn default_mode(&self) -> ToolMode {
        if self.write {
            ToolMode::Ask
        } else {
            ToolMode::Allow
        }
    }
}

pub const TOOLS: &[ToolSpec] = &[
    ToolSpec {
        name: "list_spaces",
        description: "List the Webex spaces of the user, newest activity first. Can filter by title.",
        write: false,
    },
    ToolSpec {
        name: "read_messages",
        description: "Read the recent messages of one space. Returns the oldest first.",
        write: false,
    },
    ToolSpec {
        name: "search_messages",
        description: "Search the cached messages of the user with full text search.",
        write: false,
    },
    ToolSpec {
        name: "list_people",
        description: "Search people in the Webex directory by name or email.",
        write: false,
    },
    ToolSpec {
        name: "get_person",
        description: "Look up one person by id or email.",
        write: false,
    },
    ToolSpec {
        name: "list_meetings",
        description: "List the Webex meetings of the user in a time range.",
        write: false,
    },
    ToolSpec {
        name: "get_meeting",
        description: "Get one Webex meeting by id.",
        write: false,
    },
    ToolSpec {
        name: "list_calendar_events",
        description: "List events of the Mac calendar in a time range. Works only when the user allowed calendar access.",
        write: false,
    },
    ToolSpec {
        name: "find_free_time",
        description: "Find free time slots. Uses the Webex meetings and the Mac calendar of the user. Cannot see the calendars of other people.",
        write: false,
    },
    ToolSpec {
        name: "send_message",
        description: "Send a message to a space or to one person.",
        write: true,
    },
    ToolSpec {
        name: "schedule_meeting",
        description: "Schedule a new Webex meeting.",
        write: true,
    },
    ToolSpec {
        name: "update_meeting",
        description: "Change the title, time, agenda or time zone of a Webex meeting.",
        write: true,
    },
    ToolSpec {
        name: "cancel_meeting",
        description: "Cancel a Webex meeting.",
        write: true,
    },
];

pub fn spec(name: &str) -> Option<&'static ToolSpec> {
    TOOLS.iter().find(|t| t.name == name)
}

/// The mode of a tool from the settings map. A missing or unknown value gives the default.
pub fn mode_from_settings(map: &BTreeMap<String, String>, tool: &str) -> ToolMode {
    let default = spec(tool).map(ToolSpec::default_mode).unwrap_or(ToolMode::Off);
    map.get(tool)
        .and_then(|v| ToolMode::parse(v))
        .unwrap_or(default)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn write_tools_ask_and_read_tools_allow_by_default() {
        let map = BTreeMap::new();
        for t in TOOLS {
            let want = if t.write { ToolMode::Ask } else { ToolMode::Allow };
            assert_eq!(mode_from_settings(&map, t.name), want, "{}", t.name);
        }
    }

    #[test]
    fn settings_override_the_default() {
        let mut map = BTreeMap::new();
        map.insert("send_message".to_string(), "allow".to_string());
        map.insert("list_spaces".to_string(), "off".to_string());
        map.insert("get_meeting".to_string(), "nonsense".to_string());
        assert_eq!(mode_from_settings(&map, "send_message"), ToolMode::Allow);
        assert_eq!(mode_from_settings(&map, "list_spaces"), ToolMode::Off);
        assert_eq!(mode_from_settings(&map, "get_meeting"), ToolMode::Allow);
    }

    #[test]
    fn an_unknown_tool_is_off() {
        assert_eq!(mode_from_settings(&BTreeMap::new(), "nope"), ToolMode::Off);
    }

    #[test]
    fn tool_names_are_unique() {
        let mut names: Vec<_> = TOOLS.iter().map(|t| t.name).collect();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), TOOLS.len());
    }
}
