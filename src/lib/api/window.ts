// Commands of the window life cycle. The mock in ../mock/window.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export const windowApi = {
  /** True when the system starts rustyex at login. The system is the truth. */
  autostartStatus: () => invoke<boolean>("autostart_status"),
  /** Turns launch at login on or off. Returns the state that the system reports. */
  setAutostart: (enabled: boolean) => invoke<boolean>("set_autostart", { enabled }),
  /** Turns the translucent sidebar material of the window on or off. */
  setWindowVibrancy: (enabled: boolean) => invoke<void>("set_window_vibrancy", { enabled }),
};

export type WindowApi = typeof windowApi;
