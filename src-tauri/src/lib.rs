//! Tauri shell. Commands here are the contract with `src/lib/api.ts`.

mod audio;
mod calendar;
mod commands;
mod diag;
mod incoming;
mod linkpreview;
mod links;
mod mcp;
mod mic;
mod notify;
mod popout;
mod reply;
mod shell;
mod sound;
mod spotlight;
mod state;
mod window;

/// True when an agent started the app as the stdio bridge of the MCP server.
pub fn is_mcp_bridge(args: &[String]) -> bool {
    mcp::is_bridge_invocation(args)
}

/// Runs the stdio bridge. It starts no window and prints no logs. Returns the exit code.
pub fn run_mcp_bridge(args: &[String]) -> i32 {
    mcp::run_mcp_bridge(args)
}

pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();

    // Moves the folders of the old name before anything opens a file.
    rustyex_core::migrate::migrate_data_folders();

    let builder = tauri::Builder::default();
    // Linux and Windows start a second process on a second launch. The close button only hides
    // the window, and GNOME shows no tray, so the running window must come back instead.
    // The plugin must be the first one.
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        notify::show_window(app);
    }));
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_drag::init())
        .manage(state::AppState::default())
        .manage(commands::transcribe::TranscribeState::default())
        .manage(commands::llm::LlmState::default())
        .on_window_event(window::on_window_event)
        .setup(|app| {
            #[cfg(debug_assertions)]
            incoming::start_test_incoming(app.handle());
            // Deletes preview files older than 7 days in the background.
            if let Ok(root) = commands::files::preview_cache_root(app.handle()) {
                std::thread::spawn(move || {
                    let n = commands::files::prune_cache(
                        &root,
                        commands::files::CACHE_MAX_AGE,
                        std::time::SystemTime::now(),
                    );
                    tracing::debug!(removed = n, "preview cache pruned");
                });
            }
            if let Err(e) = shell::init(app.handle()) {
                tracing::warn!("could not create the menu bar item: {e}");
            }
            let settings = rustyex_core::settings::Settings::load().unwrap_or_default();
            if let Err(e) = shell::set_hotkey(app.handle(), &settings.global_hotkey) {
                tracing::warn!("{e}");
            }
            window::set_keep_running(settings.keep_running);
            links::init(app.handle());
            spotlight::install(app.handle());
            // The MCP server is off until the user turns it on.
            use tauri::Manager as _;
            app.manage(mcp::McpState::new(app.handle()));
            if settings.mcp_enabled {
                let handle = app.handle().clone();
                let saved = settings.clone();
                tauri::async_runtime::spawn(async move {
                    handle.state::<mcp::McpState>().apply(&saved).await;
                });
            }
            // Only macOS has the material. The window is opaque on Linux and Windows.
            if cfg!(target_os = "macos")
                && settings.window_vibrancy
                && !settings.reduce_transparency
                && let Err(e) = window::set_vibrancy(app.handle(), true)
            {
                tracing::warn!("could not set the window material: {e}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            diag::ui_log,
            audio::list_audio_devices,
            audio::set_default_audio_device,
            mic::mic_start,
            mic::mic_level,
            mic::mic_stop,
            mic::mic_cancel,
            diag::system_clock,
            diag::selftest_requested,
            // begin session
            commands::session::session_status,
            commands::session::login_with_token,
            commands::session::login_oauth,
            commands::session::cancel_login,
            commands::session::auth_status,
            commands::session::logout,
            commands::session::access_token,
            commands::session::me,
            // end session
            // begin settings
            commands::settings::get_settings,
            commands::settings::save_settings,
            // end settings
            // begin linkpreview
            commands::linkpreview::fetch_link_preview,
            commands::sdkhttp::sdk_http,
            commands::sdkws::sdk_ws_open,
            commands::sdkws::sdk_ws_send,
            commands::sdkws::sdk_ws_close,
            // end linkpreview
            // begin desk
            commands::desk::take_deep_links,
            commands::desk::open_space_window,
            commands::files::file_cache_path,
            // end desk
            // begin shell
            commands::shell::update_tray,
            commands::shell::set_global_hotkey,
            // end shell
            // begin window
            commands::window::autostart_status,
            commands::window::set_autostart,
            commands::window::set_window_vibrancy,
            incoming::open_incoming_window,
            incoming::close_incoming_window,
            incoming::set_call_attention,
            incoming::notify_missed_call,
            // end window
            // begin repair
            commands::repair::repair_info,
            commands::repair::repair_rebuild_search,
            commands::repair::repair_recount_unread,
            commands::repair::repair_clear_cache,
            // end repair
            // begin mcp
            commands::mcp::mcp_status,
            commands::mcp::mcp_apply,
            commands::mcp::mcp_token,
            commands::mcp::mcp_regenerate_token,
            commands::mcp::mcp_tools,
            commands::mcp::mcp_activity,
            commands::mcp::mcp_clear_activity,
            commands::mcp::mcp_approval_respond,
            // end mcp
            // begin sync
            commands::sync::reconcile_room,
            // end sync
            // begin rooms
            commands::rooms::rooms,
            commands::rooms::set_room_prefs,
            commands::rooms::members,
            commands::rooms::create_space,
            commands::rooms::rename_space,
            commands::rooms::add_member,
            commands::rooms::remove_member,
            commands::rooms::leave_space,
            commands::rooms::start_direct,
            commands::rooms::update_space,
            commands::rooms::delete_space,
            commands::rooms::space_details,
            commands::rooms::hide_direct,
            commands::rooms::set_moderator,
            commands::rooms::set_locked,
            commands::rooms::set_announcement_only,
            commands::prefs::room_prefs,
            commands::prefs::mark_room_prefs_synced,
            commands::prefs::set_dnd,
            commands::sound::sound_options,
            commands::sound::preview_sound,
            commands::spotlight::spotlight_index,
            commands::spotlight::spotlight_remove,
            commands::spotlight::spotlight_clear,
            // end rooms
            // begin messages
            commands::messages::messages,
            commands::messages::load_older,
            commands::messages::thread,
            commands::messages::threads,
            commands::messages::mark_thread_read,
            commands::messages::send_message,
            commands::messages::send_file,
            commands::messages::edit_message,
            commands::messages::delete_message,
            commands::messages::mentions,
            // end messages
            // begin export
            commands::export::export_messages,
            commands::export::save_text_file,
            // end export
            // begin people
            commands::people::search_people,
            commands::people::person_profile,
            commands::people::people_status,
            commands::people::personal_room,
            // end people
            // begin search
            commands::search::search,
            commands::search::search_files,
            commands::search::index_status,
            commands::search::set_backfill,
            // end search
            // begin read
            commands::read::mark_read,
            commands::read::mark_unread,
            commands::read::set_server_read_marker,
            commands::read::first_unread,
            // end read
            // begin files
            commands::files::room_files,
            commands::files::file_info,
            commands::files::file_preview,
            commands::files::download_file,
            commands::files::open_external,
            commands::files::file_read,
            commands::files::file_open,
            commands::files::file_quick_look,
            commands::files::file_copy,
            // end files
            // begin meetings
            commands::meetings::meetings,
            commands::meetings::room_meeting_info,
            commands::meetings::create_meeting,
            commands::meetings::update_meeting,
            commands::meetings::cancel_meeting,
            commands::meetings::due_meeting_reminders,
            // end meetings
            // begin reactions
            commands::reactions::store_reactions,
            commands::reactions::store_seen_by,
            commands::reactions::reactions_for,
            commands::reactions::seen_by_for,
            // end reactions
            // begin saved
            commands::saved::save_message,
            commands::saved::unsave_message,
            commands::saved::saved,
            commands::saved::set_remote_flag,
            commands::saved::fire_due_reminders,
            // end saved
            // begin outbox
            commands::outbox::queue_message,
            commands::outbox::outbox,
            commands::outbox::cancel_outbox,
            commands::outbox::send_outbox_now,
            // end outbox
            // begin drafts
            commands::drafts::save_draft,
            commands::drafts::drafts,
            // end drafts
            // begin forward
            commands::forward::forward_message,
            // end forward
            // begin cards
            commands::cards::message_cards,
            commands::cards::submit_card,
            // end cards
            // begin recordings
            commands::recordings::recordings,
            commands::recordings::recording_play,
            commands::recordings::recording_download,
            // end recordings
            // begin teams
            // end teams
            // begin avatars
            commands::avatars::avatar_cache_list,
            commands::avatars::avatar_cache_put,
            commands::avatars::avatar_cache_remove,
            // end avatars
            // begin transcribe
            commands::sdk::sdk_file_status,
            commands::sdk::sdk_remove,
            commands::sdk::sdk_open_folder,
            commands::transcribe::transcribe_model_status,
            commands::transcribe::transcribe_model_download,
            commands::transcribe::transcribe_model_cancel,
            commands::transcribe::transcribe_start,
            commands::transcribe::transcribe_push,
            commands::transcribe::transcribe_stop,
            commands::transcribe::transcripts,
            commands::transcribe::transcript_read,
            commands::transcribe::transcript_reveal,
            commands::transcribe::transcript_share,
            commands::transcribe::transcript_search,
            // begin webex notes
            commands::calendar::calendar_access,
            commands::calendar::calendar_request_access,
            commands::calendar::calendar_events,
            commands::webex_notes::webex_transcripts,
            commands::webex_notes::webex_transcript_read,
            commands::webex_notes::webex_summary,
            // end webex notes
            // end transcribe
            // begin llm
            commands::llm::llm_model_status,
            commands::llm::llm_model_download,
            commands::llm::llm_model_cancel,
            commands::llm::llm_model_remove,
            commands::llm::llm_cancel,
            commands::llm::llm_summarize_transcript,
            commands::llm::llm_summarize_unread,
            commands::llm::llm_summary_read,
            commands::llm::llm_summarize_range,
            commands::llm::llm_summarize_thread,
            commands::llm::llm_rewrite,
            commands::llm::llm_translate,
            commands::llm::llm_extract_meeting,
            commands::llm::llm_ask,
            commands::llm::ask_retrieve,
            // end llm
        ])
        .build(tauri::generate_context!())
        .expect("error while building rustyex")
        .run(|app, event| window::on_run_event(app, &event));
}
