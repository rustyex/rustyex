//! User settings in a TOML file in the config dir. Examples are
//! ~/Library/Application Support/rustyex/settings.toml on macOS,
//! ~/.config/rustyex/settings.toml on Linux and %APPDATA%\rustyex\settings.toml on Windows.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// "system", "light" or "dark", or the name of a custom theme.
    pub theme: String,
    /// Color theme: "copper", "soft", "midnight" or "catppuccin".
    pub palette: String,
    /// "comfortable" or "compact".
    pub density: String,
    pub send_on_enter: bool,
    /// OAuth integration client id from developer.webex.com. Optional.
    pub oauth_client_id: Option<String>,
    /// OAuth client secret on its way in from the UI. The app moves it to the credential store and
    /// never writes it to this file. See src-tauri/src/commands/settings.rs.
    pub oauth_client_secret: Option<String>,
    /// Extended Webex features through the read bridge. On by default.
    pub bridge: bool,
    /// Show desktop notifications for new messages in rooms that are not muted.
    pub notifications: bool,
    /// Join meetings and calls inside rustyex. When false, every entry point opens the browser.
    pub in_app_calls: bool,
    /// Also show thread replies in the main timeline.
    pub show_thread_replies: bool,
    /// Messages of one author closer together than this many minutes share one header.
    /// 0 means always. Then only another author starts a new group.
    pub group_minutes: u32,
    /// Seconds that rustyex holds a new text message before it sends it. The user can undo
    /// during this time. 0 turns the hold off.
    pub undo_send_seconds: u32,
    /// Clock format. "system" follows the OS locale. "12h" or "24h" force one.
    pub time_format: String,
    /// Last microphone, camera and speaker. None means the system default.
    pub mic_device_id: Option<String>,
    pub camera_device_id: Option<String>,
    pub speaker_device_id: Option<String>,
    /// Base text size in px. Used by the text size setting.
    pub font_size: u32,
    /// Webview zoom factor. 1.0 is 100 percent.
    pub zoom: f64,
    /// Video background in calls. "none", "blur", "image:<id>" for a built-in image, or "custom".
    /// The custom image itself stays in the webview storage.
    pub video_background: String,
    /// GIPHY API key for the GIF tab of the emoji picker. None turns the tab off.
    pub giphy_api_key: Option<String>,
    /// Space in the second pane of the split view. None means the split view is closed.
    pub split_room_id: Option<String>,
    /// Width share of the first pane in the split view, from 0.25 to 0.75.
    pub split_ratio: f64,
    /// Quiet hours. Local only. They mute notifications and sounds like Do not disturb.
    pub quiet_hours_enabled: bool,
    /// Days of the week that have quiet hours. 0 is Sunday and 6 is Saturday.
    /// An overnight range belongs to the day on which it starts.
    pub quiet_days: Vec<u8>,
    /// Start and end of the quiet hours as "HH:MM" in local time.
    pub quiet_start: String,
    pub quiet_end: String,
    /// VIP messages get through Do not disturb and quiet hours.
    pub vip_through_quiet: bool,
    /// Focus mode. While on, the room list, the badge, the tray count and notifications show
    /// only the chosen folders and the VIP people.
    pub focus_enabled: bool,
    /// Folders that focus mode keeps.
    pub focus_folders: Vec<String>,
    /// Focus mode also keeps direct spaces with VIP people and messages from VIP people.
    pub focus_vips: bool,
    /// End of focus mode as milliseconds since the Unix epoch. None means it has no end.
    pub focus_until: Option<i64>,
    /// System wide shortcut that brings the window to the front and opens the command palette.
    /// A Tauri accelerator such as "CommandOrControl+Shift+Space". Empty turns it off.
    pub global_hotkey: String,
    /// Optional OAuth scopes that the login asks for besides the base scopes, for example
    /// "meeting:transcripts_read". The integration must have them, or Webex rejects the login.
    pub oauth_optional_scopes: Vec<String>,
    /// Closing the window hides it and the app keeps running in the menu bar. Cmd+Q and the
    /// menu bar Quit end the app.
    pub keep_running: bool,
    /// Sort of the room list. "activity", "unread", "name" or "manual".
    pub room_sort: String,
    /// Room ids in the order that the user set by drag and drop. Used by the sort "manual".
    pub room_order: Vec<String>,
    /// Translucent window material behind the sidebar. macOS only.
    pub window_vibrancy: bool,
    /// Use the accent color of the system instead of the color of the theme.
    pub system_accent: bool,
    /// Solid surfaces instead of glass. The system setting Reduce transparency does the same.
    pub reduce_transparency: bool,
    /// The MCP server for AI agents. Off until the user turns it on.
    pub mcp_enabled: bool,
    /// Port of the MCP server on 127.0.0.1.
    pub mcp_port: u16,
    /// Mode per MCP tool. "ask", "allow" or "off". A missing tool uses its default.
    pub mcp_tools: std::collections::BTreeMap<String, String>,
    /// VIP people. The key is the person id and the value is the display name.
    pub vips: std::collections::BTreeMap<String, String>,
    /// Notification sound per space. The key is the space id. See `attention::Sound` for the values.
    pub space_sounds: std::collections::BTreeMap<String, String>,
    /// Plays a ringback tone while an outgoing direct call rings.
    pub call_ringback: bool,
    /// Shows an incoming call in a small window at the bottom right of the screen.
    pub incoming_window: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            palette: "copper".into(),
            density: "comfortable".into(),
            send_on_enter: true,
            oauth_client_id: None,
            oauth_client_secret: None,
            bridge: true,
            notifications: true,
            in_app_calls: true,
            show_thread_replies: false,
            group_minutes: 5,
            undo_send_seconds: 5,
            time_format: "system".into(),
            mic_device_id: None,
            camera_device_id: None,
            speaker_device_id: None,
            font_size: 14,
            zoom: 1.0,
            video_background: "none".into(),
            giphy_api_key: None,
            split_room_id: None,
            split_ratio: 0.5,
            quiet_hours_enabled: false,
            quiet_days: vec![0, 1, 2, 3, 4, 5, 6],
            quiet_start: "22:00".into(),
            quiet_end: "07:00".into(),
            vip_through_quiet: true,
            focus_enabled: false,
            focus_folders: Vec::new(),
            focus_vips: true,
            focus_until: None,
            global_hotkey: "CommandOrControl+Shift+Space".into(),
            oauth_optional_scopes: Vec::new(),
            keep_running: true,
            room_sort: "activity".into(),
            room_order: Vec::new(),
            window_vibrancy: false,
            system_accent: false,
            reduce_transparency: false,
            mcp_enabled: false,
            mcp_port: 47830,
            mcp_tools: std::collections::BTreeMap::new(),
            vips: std::collections::BTreeMap::new(),
            space_sounds: std::collections::BTreeMap::new(),
            call_ringback: true,
            incoming_window: true,
        }
    }
}

impl Settings {
    /// Path of the settings file in the user config dir.
    pub fn path() -> crate::Result<PathBuf> {
        let dir = dirs::config_dir()
            .ok_or_else(|| crate::Error::Settings("no config directory on this system".into()))?;
        Ok(dir.join("rustyex").join("settings.toml"))
    }

    /// Loads the settings. A missing file returns the defaults.
    pub fn load() -> crate::Result<Self> {
        Self::load_from(&Self::path()?)
    }

    pub fn save(&self) -> crate::Result<()> {
        self.save_to(&Self::path()?)
    }

    pub fn load_from(path: &Path) -> crate::Result<Self> {
        match std::fs::read_to_string(path) {
            Ok(text) => toml::from_str(&text).map_err(|e| crate::Error::Settings(e.to_string())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Self::default()),
            Err(e) => Err(e.into()),
        }
    }

    pub fn save_to(&self, path: &Path) -> crate::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let text =
            toml::to_string_pretty(self).map_err(|e| crate::Error::Settings(e.to_string()))?;
        std::fs::write(path, text)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir()
            .join(format!("rustyex-test-{}-{name}", std::process::id()))
            .join("settings.toml")
    }

    #[test]
    fn missing_file_gives_defaults() {
        let p = temp_path("missing");
        assert_eq!(Settings::load_from(&p).unwrap(), Settings::default());
    }

    #[test]
    fn roundtrip_and_partial_file() {
        let p = temp_path("roundtrip");
        let s = Settings {
            theme: "dark".into(),
            send_on_enter: false,
            oauth_client_id: Some("abc".into()),
            oauth_client_secret: Some("sec".into()),
            bridge: false,
            notifications: false,
            ..Settings::default()
        };
        s.save_to(&p).unwrap();
        assert_eq!(Settings::load_from(&p).unwrap(), s);
        std::fs::write(&p, "theme = \"light\"\n").unwrap();
        let loaded = Settings::load_from(&p).unwrap();
        assert_eq!(loaded.theme, "light");
        assert!(loaded.send_on_enter);
        assert!(loaded.notifications);
        assert!(loaded.in_app_calls);
        assert!(!loaded.show_thread_replies);
        assert_eq!(loaded.group_minutes, 5);
        assert_eq!(loaded.undo_send_seconds, 5);
        assert_eq!(loaded.mic_device_id, None);
        assert_eq!(loaded.font_size, 14);
        assert!(loaded.bridge);
        assert_eq!(loaded.oauth_client_secret, None);
        assert_eq!(loaded.zoom, 1.0);
        assert_eq!(loaded.video_background, "none");
        assert_eq!(loaded.giphy_api_key, None);
        assert_eq!(loaded.split_room_id, None);
        assert_eq!(loaded.split_ratio, 0.5);
        assert!(!loaded.quiet_hours_enabled);
        assert_eq!(loaded.quiet_days, vec![0, 1, 2, 3, 4, 5, 6]);
        assert_eq!(loaded.quiet_start, "22:00");
        assert_eq!(loaded.quiet_end, "07:00");
        assert_eq!(loaded.global_hotkey, "CommandOrControl+Shift+Space");
        assert!(loaded.keep_running);
        assert_eq!(loaded.room_sort, "activity");
        assert!(loaded.room_order.is_empty());
        assert!(!loaded.window_vibrancy);
        assert!(!loaded.system_accent);
        assert!(!loaded.reduce_transparency);
        assert!(!loaded.mcp_enabled);
        assert_eq!(loaded.mcp_port, 47830);
        assert!(loaded.mcp_tools.is_empty());
        assert!(loaded.incoming_window);
        assert!(loaded.vip_through_quiet);
        assert!(!loaded.focus_enabled);
        assert!(loaded.focus_folders.is_empty());
        assert!(loaded.focus_vips);
        assert_eq!(loaded.focus_until, None);
        assert!(loaded.vips.is_empty());
        assert!(loaded.space_sounds.is_empty());
        let dev = Settings {
            mic_device_id: Some("mic1".into()),
            camera_device_id: Some("cam1".into()),
            speaker_device_id: Some("spk1".into()),
            font_size: 16,
            zoom: 1.25,
            video_background: "image:dusk".into(),
            giphy_api_key: Some("key".into()),
            split_room_id: Some("room-2".into()),
            split_ratio: 0.4,
            quiet_hours_enabled: true,
            quiet_days: vec![1, 2, 3],
            quiet_start: "20:30".into(),
            quiet_end: "06:15".into(),
            global_hotkey: String::new(),
            keep_running: false,
            room_sort: "manual".into(),
            room_order: vec!["r2".into(), "r1".into()],
            window_vibrancy: true,
            system_accent: true,
            reduce_transparency: true,
            mcp_enabled: true,
            mcp_port: 50123,
            mcp_tools: [("send_message".to_string(), "allow".to_string())].into(),
            vip_through_quiet: false,
            focus_enabled: true,
            focus_folders: vec!["Work".into()],
            focus_vips: false,
            focus_until: Some(1_800_000_000_000),
            vips: [("p1".to_string(), "Ada".to_string())].into(),
            space_sounds: [("r1".to_string(), "system:Glass".to_string())].into(),
            ..Settings::default()
        };
        dev.save_to(&p).unwrap();
        assert_eq!(Settings::load_from(&p).unwrap(), dev);
        std::fs::write(&p, "theme = [").unwrap();
        assert!(Settings::load_from(&p).is_err());
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }
}
