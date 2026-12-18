// Commands of the window life cycle. The mock in ../mock/window.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export const windowApi = {
  /** True when the system starts rustyex at login. The system is the truth. */
  autostartStatus: () => invoke<boolean>("autostart_status"),
  /** Turns launch at login on or off. Returns the state that the system reports. */
  setAutostart: (enabled: boolean) => invoke<boolean>("set_autostart", { enabled }),
  /** Turns the translucent sidebar material of the window on or off. */
  setWindowVibrancy: (enabled: boolean) => invoke<void>("set_window_vibrancy", { enabled }),
  /** Opens the small window of an incoming call at the bottom right of the screen. */
  openIncomingWindow: () => invoke<void>("open_incoming_window"),
  /** Closes the incoming call window. With focusMain the main window comes to the front. */
  closeIncomingWindow: (focusMain: boolean) => invoke<void>("close_incoming_window", { focusMain }),
  /** Bounces the dock icon or flashes the taskbar button while a call rings. False stops it. */
  setCallAttention: (on: boolean) => invoke<void>("set_call_attention", { on }),
  /** Shows the system notification of a missed call. The rustyex:// link opens the direct space after a click. */
  notifyMissedCall: (title: string, body: string, link: string | null) => invoke<void>("notify_missed_call", { title, body, link }),
};

export type WindowApi = typeof windowApi;
