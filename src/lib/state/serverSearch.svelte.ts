// Search all of Webex. It runs after the local search and asks the search service of Webex.
// The results join the local hits without duplicates. Demo mode uses mock data.
// Without the SDK the step is hidden. Untested against the real service.
import { api, isTauri } from "../api";
import { getSdk } from "../bridge/sdk";
import { searchServer, setServerSearchDebug } from "../bridge/serverSearch";
import { reportFail } from "../bridge/status";
import { sdkAvailable } from "../calls/availability";
import type { SearchHit } from "../types";
import { app } from "./core.svelte";

/** True in demo mode, and in the app with the SDK and the setting "Extended Webex features". */
export function serverSearchAvailable(): boolean {
  return !isTauri || (sdkAvailable() && app.settings.bridge !== false && !!app.me);
}

function uiLog(msg: string) {
  if (!isTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("ui_log", { msg })).catch(() => {});
}

/** Searches Webex. Null when the search failed. */
export async function searchAllOfWebex(query: string): Promise<SearchHit[] | null> {
  if (!serverSearchAvailable()) return null;
  const rooms = app.rooms.map((r) => ({ id: r.id, title: r.title }));
  if (!isTauri) {
    const { demoServerSearch } = await import("../mock/serverSearch");
    return demoServerSearch(query);
  }
  setServerSearchDebug(uiLog);
  try {
    return await searchServer(await getSdk(await api.accessToken()), query, rooms, app.me?.id ?? "");
  } catch (e) {
    reportFail("serverSearch", "The SDK did not start", e);
    uiLog(`[search] sdk failed ${String((e as Error)?.name ?? "Error").slice(0, 40)}`);
    return null;
  }
}
