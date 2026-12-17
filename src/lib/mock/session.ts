// Mock of the session commands for demo mode. Same shape as ../api/session.ts.
import type { SessionApi } from "../api/session";
import { state, ME, delay } from "./core";

export const sessionMock: SessionApi = {
  accessToken: async () => "mock-token",
  sessionStatus: () => delay(state.loggedIn ? "loggedIn" : "loggedOut", 200),
  loginWithToken: async (token: string) => {
    await delay(null, 400);
    if (token.trim().length < 8) throw "Token rejected. Mock mode accepts any token with 8 or more characters.";
    state.loggedIn = true;
    return ME;
  },
  loginOauth: async () => {
    await delay(null, 800);
    state.loggedIn = true;
    return ME;
  },
  cancelLogin: async () => {},
  authStatus: async () => ({ kind: "pat" as const, expiresAt: null }),
  logout: async () => { state.loggedIn = false; },
  me: async () => (state.loggedIn ? ME : null),
};
