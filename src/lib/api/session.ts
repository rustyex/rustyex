// Commands of the session area. The mock in ../mock/session.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { AuthStatus, MeView } from "../types";

export const sessionApi = {
  sessionStatus: () => invoke<"loggedIn" | "loggedOut">("session_status"),
  loginWithToken: (token: string) => invoke<MeView>("login_with_token", { token }),
  /** Opens the browser and waits for the Webex login. */
  loginOauth: () => invoke<MeView>("login_oauth"),
  cancelLogin: () => invoke<void>("cancel_login"),
  authStatus: () => invoke<AuthStatus>("auth_status"),
  logout: () => invoke<void>("logout"),
  /** The current access token, for the call SDK. Never log it. */
  accessToken: () => invoke<string>("access_token"),
  me: () => invoke<MeView | null>("me"),
};

export type SessionApi = typeof sessionApi;
