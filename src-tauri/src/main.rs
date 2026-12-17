#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    // An agent starts the app with --mcp-stdio. This runs the bridge and opens no window.
    if rustyex_app_lib::is_mcp_bridge(&args) {
        std::process::exit(rustyex_app_lib::run_mcp_bridge(&args));
    }
    rustyex_app_lib::run()
}
